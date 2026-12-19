/* ================== 数学引擎：解析 / 求值 / 符号求导 / 排版渲染 ================== */
var MathX = (function () {
  var CONSTS = { pi: Math.PI, e: Math.E, tau: Math.PI * 2, phi: (1 + Math.sqrt(5)) / 2 };

  function tokenize(src) {
    var s = String(src == null ? "" : src)
      .replace(/×/g, "*").replace(/÷/g, "/").replace(/[−–—]/g, "-")
      .replace(/π/g, "pi").replace(/√/g, "sqrt").replace(/²/g, "^2").replace(/³/g, "^3")
      .replace(/（/g, "(").replace(/）/g, ")").replace(/，/g, ",")
      .replace(/≥|≧/g, ">=").replace(/≤|≦/g, "<=").replace(/≠/g, "!=")
      .replace(/＞/g, ">").replace(/＜/g, "<").replace(/＝/g, "=");
    var out = [], i = 0;
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) {
        var j = i;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        if (s[j] === "e" || s[j] === "E") {
          var k = j + 1;
          if (s[k] === "+" || s[k] === "-") k++;
          var m = k;
          while (m < s.length && /[0-9]/.test(s[m])) m++;
          if (m > k) j = m;
        }
        var num = parseFloat(s.slice(i, j));
        if (isNaN(num)) throw new Error("数字写错了：" + s.slice(i, j));
        out.push({ t: "num", v: num }); i = j; continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        var j2 = i;
        while (j2 < s.length && /[A-Za-z_0-9]/.test(s[j2])) j2++;
        out.push({ t: "id", v: s.slice(i, j2) }); i = j2; continue;
      }
      if (c === ">" || c === "<") {
        if (s[i + 1] === "=") { out.push({ t: "cmp", v: c + "=" }); i += 2; }
        else { out.push({ t: "cmp", v: c }); i++; }
        continue;
      }
      if (c === "!") {
        if (s[i + 1] === "=") { out.push({ t: "cmp", v: "!=" }); i += 2; }
        else { out.push({ t: "op", v: "!" }); i++; }
        continue;
      }
      if ("+-*/^%,".indexOf(c) >= 0) { out.push({ t: "op", v: c }); i++; continue; }
      if ("([{".indexOf(c) >= 0) { out.push({ t: "lp", v: c }); i++; continue; }
      if (")]}".indexOf(c) >= 0) { out.push({ t: "rp", v: c }); i++; continue; }
      if (c === "=") { out.push({ t: "eq", v: c }); i++; continue; }
      throw new Error("看不懂的符号：" + c);
    }
    return out;
  }

  function parse(src) {
    var toks = tokenize(src);
    var p = 0;
    function peek() { return toks[p]; }
    function next() { return toks[p++]; }

    function expr() { return addsub(); }
    function addsub() {
      var a = muldiv();
      while (peek() && peek().t === "op" && (peek().v === "+" || peek().v === "-")) {
        var op = next().v;
        a = { t: "bin", op: op, a: a, b: muldiv() };
      }
      return a;
    }
    function muldiv() {
      var a = unary();
      for (;;) {
        var tk = peek();
        if (tk && tk.t === "op" && (tk.v === "*" || tk.v === "/" || tk.v === "%")) {
          next();
          a = { t: "bin", op: tk.v, a: a, b: unary() };
        } else if (tk && (tk.t === "num" || tk.t === "id" || tk.t === "lp")) {
          a = { t: "bin", op: "*", a: a, b: unary(), implicit: true };
        } else break;
      }
      return a;
    }
    function unary() {
      var tk = peek();
      if (tk && tk.t === "op" && (tk.v === "-" || tk.v === "+")) {
        next();
        return { t: "un", op: tk.v, a: unary() };
      }
      return power();
    }
    function power() {
      var a = postfix();
      if (peek() && peek().t === "op" && peek().v === "^") {
        next();
        a = { t: "bin", op: "^", a: a, b: unary() };
      }
      return a;
    }
    function postfix() {
      var a = primary();
      while (peek() && peek().t === "op" && peek().v === "!") {
        next();
        a = { t: "call", f: "fact", args: [a] };
      }
      return a;
    }
    function primary() {
      var tk = next();
      if (!tk) throw new Error("表达式不完整");
      if (tk.t === "num") return { t: "num", v: tk.v };
      if (tk.t === "id") {
        if (peek() && peek().t === "lp") return { t: "call", f: tk.v, args: arglist() };
        return { t: "var", n: tk.v };
      }
      if (tk.t === "lp") {
        var e = expr();
        var r = next();
        if (!r || r.t !== "rp") throw new Error("括号没配对");
        return { t: "group", a: e };
      }
      throw new Error("这里不该出现：" + (tk.v || tk.t));
    }
    function arglist() {
      next();
      var args = [];
      if (peek() && peek().t === "rp") { next(); return args; }
      for (;;) {
        args.push(expr());
        var tk = peek();
        if (tk && tk.t === "op" && tk.v === ",") { next(); continue; }
        var r = next();
        if (!r || r.t !== "rp") throw new Error("括号没配对");
        break;
      }
      return args;
    }

    var ast = expr();
    if (peek() && peek().t === "cmp") {
      var cop = next().v;
      var rhs = expr();
      ast = { t: "cmp", op: cop, a: ast, b: rhs };
    }
    if (p < toks.length) throw new Error("多余的内容：" + String(toks[p].v));
    return ast;
  }

  function parseEquation(src) {
    var toks = tokenize(src);
    var eq = -1;
    for (var i = 0; i < toks.length; i++) if (toks[i].t === "eq") { eq = i; break; }
    if (eq < 0) return null;
    var left = toks.slice(0, eq), right = toks.slice(eq + 1);
    if (!left.length || !right.length) throw new Error("等号两边都要写东西");
    return { left: rebuild(left), right: rebuild(right) };
  }

  function rebuild(toks) {
    // 用临时解析器吃 token 数组
    var src = toks.map(function (t) { return t.t === "id" ? t.v : (t.v === undefined ? "" : t.v); }).join("");
    return parse(src);
  }

  /* ---------------- 求值 ---------------- */
  function evalNode(node, scope, opts) {
    scope = scope || {};
    opts = opts || {};
    var deg = !!opts.deg;
    switch (node.t) {
      case "num": return node.v;
      case "var":
        if (node.n in scope) return scope[node.n];
        if (node.n in CONSTS) return CONSTS[node.n];
        throw new Error("不认识的变量：" + node.n);
      case "group": return evalNode(node.a, scope, opts);
      case "un": {
        var v = evalNode(node.a, scope, opts);
        return node.op === "-" ? -v : v;
      }
      case "bin": {
        var a = evalNode(node.a, scope, opts), b = evalNode(node.b, scope, opts);
        if (node.op === "+") return a + b;
        if (node.op === "-") return a - b;
        if (node.op === "*") return a * b;
        if (node.op === "/") return a / b;
        if (node.op === "%") return a % b;
        if (node.op === "^") return Math.pow(a, b);
        break;
      }
      case "cmp": {
        var ca = evalNode(node.a, scope, opts), cb = evalNode(node.b, scope, opts);
        if (node.op === ">") return ca > cb;
        if (node.op === "<") return ca < cb;
        if (node.op === ">=") return ca >= cb;
        if (node.op === "<=") return ca <= cb;
        if (node.op === "!=") return Math.abs(ca - cb) > 1e-12;
        if (node.op === "==") return Math.abs(ca - cb) <= 1e-12;
        break;
      }
      case "call": return callFn(node.f, node.args.map(function (x) { return evalNode(x, scope, opts); }), node, scope, opts);
    }
    throw new Error("算不了");
  }

  function toRad(v, deg) { return deg ? v * Math.PI / 180 : v; }
  function fromRad(v, deg) { return deg ? v * 180 / Math.PI : v; }

  function callFn(f, args, node, scope, opts) {
    var deg = !!opts.deg;
    f = String(f).toLowerCase();
    switch (f) {
      case "sin": return Math.sin(toRad(args[0], deg));
      case "cos": return Math.cos(toRad(args[0], deg));
      case "tan": return Math.tan(toRad(args[0], deg));
      case "asin": return fromRad(Math.asin(args[0]), deg);
      case "acos": return fromRad(Math.acos(args[0]), deg);
      case "atan": return fromRad(Math.atan(args[0]), deg);
      case "sinh": return Math.sinh(args[0]);
      case "cosh": return Math.cosh(args[0]);
      case "tanh": return Math.tanh(args[0]);
      case "ln": return Math.log(args[0]);
      case "log": case "lg": return Math.log(args[0]) / Math.LN10;
      case "log2": return Math.log(args[0]) / Math.LN2;
      case "exp": return Math.exp(args[0]);
      case "sqrt": return Math.sqrt(args[0]);
      case "cbrt": return Math.cbrt(args[0]);
      case "abs": return Math.abs(args[0]);
      case "floor": return Math.floor(args[0]);
      case "ceil": return Math.ceil(args[0]);
      case "round": return Math.round(args[0]);
      case "sign": return Math.sign(args[0]);
      case "min": return Math.min.apply(null, args);
      case "max": return Math.max.apply(null, args);
      case "hypot": return Math.hypot.apply(null, args);
      case "mod": return args[0] % args[1];
      case "pow": return Math.pow(args[0], args[1]);
      case "fact": return factorial(args[0]);
      case "comb": case "c": case "ncr": case "binomial": return binomial(args[0], args[1]);
      case "perm": case "a": case "p": case "npr": return permutation(args[0], args[1]);
      case "diff": {
        var d = differentiate(node.args[0], "x");
        return evalNode(d, scope, opts);
      }
      default:
        throw new Error("不认识的函数：" + f);
    }
  }

  function factorial(n) {
    if (n < 0 || Math.floor(n) !== n) throw new Error("阶乘要非负整数");
    var r = 1;
    for (var i = 2; i <= n; i++) r *= i;
    return r;
  }

  /* 组合数 C(n,k) = n!/(k!(n-k)!) */
  function binomial(n, k) {
    if (Math.floor(n) !== n || Math.floor(k) !== k) throw new Error("C(n,k) 的 n 和 k 要是非负整数");
    if (n < 0 || k < 0) throw new Error("C(n,k) 的 n 和 k 不能是负数");
    if (k > n) return 0;
    k = Math.min(k, n - k);
    var r = 1;
    for (var i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
    return Math.round(r);
  }

  /* 排列数 A(n,k) = n!/(n-k)! */
  function permutation(n, k) {
    if (Math.floor(n) !== n || Math.floor(k) !== k) throw new Error("A(n,k) 的 n 和 k 要是非负整数");
    if (n < 0 || k < 0) throw new Error("A(n,k) 的 n 和 k 不能是负数");
    if (k > n) return 0;
    var r = 1;
    for (var i = 0; i < k; i++) r *= n - i;
    return Math.round(r);
  }

  /* ---------------- 求导 ---------------- */
  function num(v) { return { t: "num", v: v }; }
  function bin(op, a, b) { return { t: "bin", op: op, a: a, b: b }; }
  function call(f, args) { return { t: "call", f: f, args: args }; }
  function neg(a) { return { t: "un", op: "-", a: a }; }

  function hasVar(node, name) {
    if (!node) return false;
    switch (node.t) {
      case "var": return node.n === name;
      case "num": return false;
      case "group": return hasVar(node.a, name);
      case "un": return hasVar(node.a, name);
      case "bin": return hasVar(node.a, name) || hasVar(node.b, name);
      case "call": return node.args.some(function (a) { return hasVar(a, name); });
    }
    return false;
  }

  function differentiate(node, v) {
    v = v || "x";
    switch (node.t) {
      case "num": return num(0);
      case "var": return num(node.n === v ? 1 : 0);
      case "group": return differentiate(node.a, v);
      case "un": return neg(differentiate(node.a, v));
      case "bin": {
        var a = node.a, b = node.b, da = differentiate(a, v), db = differentiate(b, v);
        if (node.op === "+") return bin("+", da, db);
        if (node.op === "-") return bin("-", da, db);
        if (node.op === "*") return bin("+", bin("*", da, b), bin("*", a, db));
        if (node.op === "/") return bin("/", bin("-", bin("*", da, b), bin("*", a, db)), bin("^", b, num(2)));
        if (node.op === "^") {
          if (!hasVar(b, v)) return bin("*", bin("*", b, bin("^", a, bin("-", b, num(1)))), da);
          var ln = call("ln", [a]);
          var inner = bin("+", bin("*", db, ln), bin("/", bin("*", b, da), a));
          return bin("*", bin("^", a, b), inner);
        }
        break;
      }
      case "call": {
        var arg = node.args[0];
        var d = differentiate(arg, v);
        switch (node.f) {
          case "sin": return bin("*", call("cos", [arg]), d);
          case "cos": return neg(bin("*", call("sin", [arg]), d));
          case "tan": return bin("/", d, bin("^", call("cos", [arg]), num(2)));
          case "ln": return bin("/", d, arg);
          case "log": case "lg": return bin("/", d, bin("*", arg, call("ln", [num(10)])));
          case "log2": return bin("/", d, bin("*", arg, call("ln", [num(2)])));
          case "exp": return bin("*", call("exp", [arg]), d);
          case "sqrt": return bin("/", d, bin("*", num(2), call("sqrt", [arg])));
          case "abs": return bin("*", call("sign", [arg]), d);
          case "asin": return bin("/", d, call("sqrt", [bin("-", num(1), bin("^", arg, num(2)))]));
          case "acos": return neg(bin("/", d, call("sqrt", [bin("-", num(1), bin("^", arg, num(2)))])));
          case "atan": return bin("/", d, bin("+", num(1), bin("^", arg, num(2))));
          case "sinh": return bin("*", call("cosh", [arg]), d);
          case "cosh": return bin("*", call("sinh", [arg]), d);
          case "tanh": return bin("*", bin("-", num(1), bin("^", call("tanh", [arg]), num(2))), d);
          case "cbrt": return bin("/", d, bin("*", num(3), bin("^", call("cbrt", [arg]), num(2))));
          case "diff": return differentiate(differentiate(arg, v), v);
        }
        throw new Error("不会对 " + node.f + " 求导");
      }
    }
    throw new Error("不会求导");
  }

  /* ---------------- 化简 ---------------- */
  function isNum(n, v) { return n && n.t === "num" && (v === undefined || Math.abs(n.v - v) < 1e-12); }

  function simplify(node) {
    if (!node) return node;
    if (node.t === "group") return simplify(node.a);
    if (node.t === "un") {
      var a = simplify(node.a);
      if (isNum(a)) return num(node.op === "-" ? -a.v : a.v);
      return node.op === "-" ? neg(a) : a;
    }
    if (node.t === "bin") {
      var A = simplify(node.a), B = simplify(node.b);
      if (isNum(A) && isNum(B)) {
        try { return num(evalNode({ t: "bin", op: node.op, a: A, b: B }, {}) ); } catch (e) {}
      }
      if (node.op === "+") {
        if (isNum(A, 0)) return B;
        if (isNum(B, 0)) return A;
      }
      if (node.op === "-") {
        if (isNum(B, 0)) return A;
        if (isNum(A, 0)) return neg(B);
      }
      if (node.op === "*") {
        if (isNum(A, 0) || isNum(B, 0)) return num(0);
        if (isNum(A, 1)) return B;
        if (isNum(B, 1)) return A;
        if (isNum(A, -1)) return neg(B);
        if (isNum(B, -1)) return neg(A);
      }
      if (node.op === "/") {
        if (isNum(B, 1)) return A;
        if (isNum(A, 0)) return num(0);
      }
      if (node.op === "^") {
        if (isNum(B, 1)) return A;
        if (isNum(B, 0)) return num(1);
      }
      return bin(node.op, A, B);
    }
    if (node.t === "call") return call(node.f, node.args.map(simplify));
    return node;
  }

  /* ---------------- 排版渲染 ---------------- */
  var PREC = { "+": 1, "-": 1, "*": 2, "/": 2, "%": 2, "^": 3 };
  var FN_CN = { sin: "sin", cos: "cos", tan: "tan", asin: "arcsin", acos: "arccos", atan: "arctan",
    sinh: "sinh", cosh: "cosh", tanh: "tanh", ln: "ln", log: "lg", lg: "lg", log2: "log₂",
    exp: "e^", sqrt: "√", cbrt: "∛", abs: "abs", floor: "⌊", ceil: "⌈", round: "round", sign: "sgn",
    min: "min", max: "max", hypot: "hypot", mod: "mod", pow: "pow", fact: "!", diff: "diff" };

  function fmtNum(v) {
    if (!isFinite(v)) return v > 0 ? "∞" : "-∞";
    if (Math.abs(v - Math.round(v)) < 1e-10) return String(Math.round(v));
    var s = v.toPrecision(8).replace(/0+$/, "").replace(/\.$/, "");
    return String(parseFloat(s));
  }

  var CMP_SYM = { ">": ">", "<": "<", ">=": "≥", "<=": "≤", "!=": "≠", "==": "=" };

  function render(node, parentPrec) {
    parentPrec = parentPrec || 0;
    switch (node.t) {
      case "cmp":
        return render(node.a, 1) + '<span class="mx-op"> ' + (CMP_SYM[node.op] || node.op) + " </span>" + render(node.b, 1);
      case "num": return '<span class="mx-n">' + fmtNum(node.v) + "</span>";
      case "var": return '<span class="mx-v">' + node.n + "</span>";
      case "group": return '<span class="mx-p">(</span>' + render(node.a, 0) + '<span class="mx-p">)</span>';
      case "un":
        return '<span class="mx-op">−</span>' + render(node.a, 4);
      case "bin": {
        var op = node.op;
        if (op === "/") {
          return '<span class="mx-frac"><span class="mx-num">' + render(node.a, 0) +
            '</span><span class="mx-den">' + render(node.b, 0) + "</span></span>";
        }
        if (op === "^") {
          var base = render(node.a, 3);
          if (PREC[op] && false) {}
          return '<span class="mx-pow">' + base + '<sup class="mx-exp">' + render(node.b, 0) + "</sup></span>";
        }
        var p = PREC[op] || 1;
        var left = render(node.a, p);
        var right = render(node.b, p + 1);
        if (op === "*" && node.implicit) {
          return left + '<span class="mx-imp"> </span>' + right;
        }
        var sym = op === "*" ? "×" : op === "%" ? "mod" : op;
        return left + '<span class="mx-op"> ' + sym + " </span>" + right;
      }
      case "call": {
        var f = node.f;
        if (f === "fact") return render(node.args[0], 4) + '<span class="mx-op">!</span>';
        if (f === "diff") {
          return '<span class="mx-frac mx-diff"><span class="mx-num">d</span><span class="mx-den">dx</span></span>' +
            '<span class="mx-p">(</span>' + render(node.args[0], 0) + '<span class="mx-p">)</span>';
        }
        if (f === "sqrt") {
          return '<span class="mx-sqrt"><span class="mx-r">√</span><span class="mx-rad">' +
            render(node.args[0], 0) + "</span></span>";
        }
        if (f === "abs") {
          return '<span class="mx-p">|</span>' + render(node.args[0], 0) + '<span class="mx-p">|</span>';
        }
        if (f === "exp") {
          return '<span class="mx-v">e</span><sup class="mx-exp">' + render(node.args[0], 0) + "</sup>";
        }
        var name = FN_CN[f] || f;
        return '<span class="mx-fn">' + name + "</span>" +
          '<span class="mx-p">(</span>' + node.args.map(function (a) { return render(a, 0); }).join('<span class="mx-op">,</span> ') +
          '<span class="mx-p">)</span>';
      }
    }
    return "";
  }

  function preview(src) {
    try {
      var sys = parseSystem(src);
      if (sys) return renderSystem(sys);
      var eq = parseEquation(src);
      if (eq) {
        return render(eq.left, 0) + ' <span class="mx-op">=</span> ' + render(eq.right, 0);
      }
      return render(parse(src), 0);
    } catch (e) {
      return "";
    }
  }

  /* ---------------- 数值解方程 ---------------- */
  function solve(equation, opts) {
    opts = opts || {};
    var lo = opts.lo == null ? -50 : opts.lo, hi = opts.hi == null ? 50 : opts.hi;
    var f = function (x) {
      return evalNode(equation.left, { x: x }, opts) - evalNode(equation.right, { x: x }, opts);
    };
    var roots = [], step = (hi - lo) / 2000, prevX = lo, prevY = null;
    for (var x = lo; x <= hi; x += step) {
      var y;
      try { y = f(x); } catch (e) { continue; }
      if (!isFinite(y)) { prevY = null; prevX = x; continue; }
      if (prevY !== null && Math.abs(y) < 1e-12) { roots.push(x); }
      else if (prevY !== null && prevY * y < 0) {
        var a = prevX, b = x, fa = prevY;
        for (var i = 0; i < 60; i++) {
          var m = (a + b) / 2, fm = f(m);
          if (fa * fm <= 0) b = m; else { a = m; fa = fm; }
        }
        roots.push((a + b) / 2);
      }
      prevY = y; prevX = x;
    }
    var out = [];
    roots.forEach(function (r) {
      r = Math.round(r * 1e6) / 1e6;
      if (!out.some(function (o) { return Math.abs(o - r) < 1e-5; })) out.push(r);
    });
    return out;
  }


  /* ---------------- 联立方程 ---------------- */
  function splitEqs(src) {
    return String(src || "").split(/[\n;；]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function parseSystem(src) {
    var lines = splitEqs(src);
    if (lines.length < 2) return null;
    return lines.map(function (l) {
      var eq = parseEquation(l);
      if (!eq) throw new Error("这一行没有等号：" + l);
      return eq;
    });
  }

  function collectVars(node, out) {
    if (!node) return;
    if (node.t === "var") {
      if (!(node.n in CONSTS)) out[node.n] = 1;
      return;
    }
    if (node.t === "group" || node.t === "un") return collectVars(node.a, out);
    if (node.t === "bin") { collectVars(node.a, out); collectVars(node.b, out); return; }
    if (node.t === "call") { node.args.forEach(function (a) { collectVars(a, out); }); }
  }

  function varsOfSystem(eqs) {
    var set = {};
    eqs.forEach(function (e) { collectVars(e.left, set); collectVars(e.right, set); });
    return Object.keys(set).sort();
  }

  function residual(eq, pt, opts) {
    return evalNode(eq.left, pt, opts) - evalNode(eq.right, pt, opts);
  }

  function gauss(mat, vec) {
    var n = vec.length, i, j, k;
    var a = mat.map(function (row) { return row.slice(); });
    var b = vec.slice();
    for (i = 0; i < n; i++) {
      var pivot = i;
      for (k = i + 1; k < n; k++) if (Math.abs(a[k][i]) > Math.abs(a[pivot][i])) pivot = k;
      if (Math.abs(a[pivot][i]) < 1e-12) return null;
      var t = a[i]; a[i] = a[pivot]; a[pivot] = t;
      var tb = b[i]; b[i] = b[pivot]; b[pivot] = tb;
      for (k = i + 1; k < n; k++) {
        var f = a[k][i] / a[i][i];
        if (!f) continue;
        for (j = i; j < n; j++) a[k][j] -= f * a[i][j];
        b[k] -= f * b[i];
      }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) {
      var s = b[i];
      for (j = i + 1; j < n; j++) s -= a[i][j] * x[j];
      x[i] = s / a[i][i];
    }
    return x;
  }

  function rankOf(mat) {
    var a = mat.map(function (r) { return r.slice(); });
    var rows = a.length, cols = a[0] ? a[0].length : 0;
    var rank = 0;
    for (var c = 0; c < cols && rank < rows; c++) {
      var piv = rank;
      for (var r = rank + 1; r < rows; r++) if (Math.abs(a[r][c]) > Math.abs(a[piv][c])) piv = r;
      if (Math.abs(a[piv][c]) < 1e-10) continue;
      var t = a[rank]; a[rank] = a[piv]; a[piv] = t;
      for (var r2 = rank + 1; r2 < rows; r2++) {
        var f = a[r2][c] / a[rank][c];
        if (!f) continue;
        for (var c2 = c; c2 < cols; c2++) a[r2][c2] -= f * a[rank][c2];
      }
      rank++;
    }
    return rank;
  }

  function tryLinear(eqs, vars, opts) {
    var n = vars.length;
    if (eqs.length !== n) return null;
    var zero = {};
    vars.forEach(function (v) { zero[v] = 0; });
    var c0, fi = [];
    try {
      c0 = eqs.map(function (e) { return residual(e, zero, opts); });
      for (var i = 0; i < n; i++) {
        var pi = {};
        vars.forEach(function (v, j) { pi[v] = j === i ? 1 : 0; });
        fi.push(eqs.map(function (e) { return residual(e, pi, opts); }));
      }
      var all = {};
      vars.forEach(function (v) { all[v] = 1; });
      var fa = eqs.map(function (e) { return residual(e, all, opts); });
      for (var k = 0; k < n; k++) {
        var pred = c0[k] + fi.reduce(function (s, arr) { return s + (arr[k] - c0[k]); }, 0);
        if (!isFinite(fa[k]) || Math.abs(pred - fa[k]) > 1e-6 * (1 + Math.abs(fa[k]))) return null;
      }
      // 再验证一次：用非 0/1 的采样点排除二次项等伪装成线性的情况
      var probe = {}, probe2 = {};
      vars.forEach(function (v, j) {
        probe[v] = j % 2 ? 0.61 : 0.37;
        probe2[v] = j % 2 ? 0.13 : 1.7;
      });
      var fp = eqs.map(function (e) { return residual(e, probe, opts); });
      var fp2 = eqs.map(function (e) { return residual(e, probe2, opts); });
      for (var k3 = 0; k3 < n; k3++) {
        var predP = c0[k3];
        var predP2 = c0[k3];
        for (var i3 = 0; i3 < n; i3++) {
          var coef = fi[i3][k3] - c0[k3];
          predP += coef * probe[vars[i3]];
          predP2 += coef * probe2[vars[i3]];
        }
        if (!isFinite(fp[k3]) || Math.abs(predP - fp[k3]) > 1e-6 * (1 + Math.abs(fp[k3]))) return null;
        if (!isFinite(fp2[k3]) || Math.abs(predP2 - fp2[k3]) > 1e-6 * (1 + Math.abs(fp2[k3]))) return null;
      }
    } catch (e) { return null; }
    var A = [], b = [];
    for (var k2 = 0; k2 < n; k2++) {
      A.push(fi.map(function (arr) { return arr[k2] - c0[k2]; }));
      b.push(-c0[k2]);
    }
    var sol = gauss(A, b);
    if (!sol || sol.some(function (v) { return !isFinite(v); })) {
      var aug = A.map(function (row, idx) { return row.concat([b[idx]]); });
      var rA = rankOf(A), rAug = rankOf(aug);
      return { kind: rAug > rA ? "none" : "infinite" };
    }
    return { kind: "unique", values: sol };
  }

  function tryNewton(eqs, vars, opts) {
    var n = vars.length;
    if (eqs.length !== n) return null;
    var starts = [];
    if (n === 1) starts = [[0], [1], [-1], [5]];
    else if (n === 2) starts = [[0, 0], [1, 1], [-1, 1], [2, -1]];
    else starts = [[0, 0, 0], [1, 1, 1], [-1, 0, 1]];
    var found = [];
    starts.forEach(function (st) {
      var x = st.slice();
      for (var it = 0; it < 60; it++) {
        var pt = {}, pf = [];
        vars.forEach(function (v, i) { pt[v] = x[i]; });
        var f;
        try { f = eqs.map(function (e) { return residual(e, pt, opts); }); } catch (e) { return; }
        if (f.some(function (v) { return !isFinite(v); })) return;
        var norm = Math.sqrt(f.reduce(function (s, v) { return s + v * v; }, 0));
        if (norm < 1e-11) break;
        var J = [];
        for (var k = 0; k < n; k++) { J.push(new Array(n).fill(0)); }
        for (var j = 0; j < n; j++) {
          var h = 1e-6 * (1 + Math.abs(x[j]));
          var pt2 = {}, x2 = x.slice();
          x2[j] += h;
          vars.forEach(function (v, i) { pt2[v] = x2[i]; });
          var f2;
          try { f2 = eqs.map(function (e) { return residual(e, pt2, opts); }); } catch (e) { return; }
          for (var k2 = 0; k2 < n; k2++) J[k2][j] = (f2[k2] - f[k2]) / h;
        }
        var delta = gauss(J, f.map(function (v) { return -v; }));
        if (!delta) return;
        var stepMax = 0;
        for (var i2 = 0; i2 < n; i2++) { x[i2] += delta[i2]; stepMax = Math.max(stepMax, Math.abs(delta[i2])); }
        if (!isFinite(stepMax)) return;
        if (stepMax < 1e-10) break;
      }
      var pt3 = {}, ok = true;
      vars.forEach(function (v, i) { pt3[v] = x[i]; });
      try {
        var rr = eqs.map(function (e) { return residual(e, pt3, opts); });
        if (rr.some(function (v) { return !isFinite(v) || Math.abs(v) > 1e-6; })) ok = false;
      } catch (e) { ok = false; }
      if (ok) {
        var rounded = x.map(function (v) { return Math.round(v * 1e6) / 1e6; });
        if (!found.some(function (o) {
          return o.every(function (v, i) { return Math.abs(v - rounded[i]) < 1e-4; });
        })) found.push(rounded);
      }
    });
    if (!found.length) return { kind: "none" };
    return { kind: "unique", values: found[0], all: found };
  }

  function solveSystem(eqs, opts) {
    opts = opts || {};
    var vars = varsOfSystem(eqs);
    if (!vars.length) {
      var okAll = eqs.every(function (e) {
        try { return Math.abs(residual(e, {}, opts)) < 1e-9; } catch (err) { return false; }
      });
      return { vars: [], kind: okAll ? "identity" : "none" };
    }
    if (eqs.length < vars.length) return { vars: vars, kind: "under" };
    var lin = tryLinear(eqs, vars, opts);
    if (lin) return { vars: vars, kind: lin.kind, values: lin.values };
    var num = tryNewton(eqs, vars, opts);
    if (num) return { vars: vars, kind: num.kind, values: num.values, all: num.all };
    return { vars: vars, kind: "none" };
  }


  /* ---------------- 不等式 ---------------- */
  function cmpSatisfies(op, val) {
    if (op === ">") return val > 1e-12;
    if (op === "<") return val < -1e-12;
    if (op === ">=") return val > -1e-12;
    if (op === "<=") return val < 1e-12;
    if (op === "!=") return Math.abs(val) > 1e-12;
    if (op === "==") return Math.abs(val) <= 1e-12;
    return false;
  }

  function solveInequality(node, opts) {
    opts = opts || {};
    var vars = {};
    collectVars(node.a, vars);
    collectVars(node.b, vars);
    var names = Object.keys(vars).sort();
    if (!names.length) {
      var bv;
      try { bv = !!evalNode(node, {}, opts); } catch (e) { return { kind: "error" }; }
      return { kind: "truth", truth: bv };
    }
    if (names.length > 1) return { kind: "multi", vars: names };
    var v = names[0];
    var f = function (t) {
      var s = {};
      s[v] = t;
      return evalNode(node.a, s, opts) - evalNode(node.b, s, opts);
    };
    var lo = -100, hi = 100, N = 4000, roots = [], poles = [];
    var prevX = lo, prevY = null, i, x, y;
    for (i = 0; i <= N; i++) {
      x = lo + (hi - lo) * i / N;
      try { y = f(x); } catch (e) { poles.push(x); prevY = null; prevX = x; continue; }
      if (!isFinite(y)) { poles.push(x); prevY = null; prevX = x; continue; }
      if (prevY !== null && prevY * y < 0) {
        var a = prevX, b = x, fa = prevY;
        for (var k = 0; k < 60; k++) {
          var m = (a + b) / 2;
          var fm;
          try { fm = f(m); } catch (e) { break; }
          if (fa * fm <= 0) b = m; else { a = m; fa = fm; }
        }
        roots.push((a + b) / 2);
      } else if (Math.abs(y) < 1e-12) {
        roots.push(x);
      }
      prevY = y; prevX = x;
    }
    var uniq = [];
    roots.forEach(function (r) {
      r = Math.round(r * 1e6) / 1e6;
      if (!uniq.some(function (o) { return Math.abs(o - r) < 1e-4; })) uniq.push(r);
    });
    uniq.sort(function (a, b) { return a - b; });

    var poleXs = [];
    poles.forEach(function (p) {
      if (!isFinite(p)) return;
      if (!poleXs.some(function (o) { return Math.abs(o - p) < 1e-6; })) poleXs.push(p);
    });
    var marks = [];
    uniq.forEach(function (r) { marks.push({ x: r, pole: false }); });
    poleXs.forEach(function (p) {
      if (!marks.some(function (m) { return Math.abs(m.x - p) < 1e-6; })) marks.push({ x: p, pole: true });
    });
    marks.sort(function (a, b) { return a.x - b.x; });
    var cuts = [{ x: -Infinity, pole: false }].concat(marks, [{ x: Infinity, pole: false }]);
    var intervals = [];
    var inclBound = (node.op === ">=" || node.op === "<=");
    for (var j = 0; j < cuts.length - 1; j++) {
      var l = cuts[j].x, h = cuts[j + 1].x;
      var lPole = cuts[j].pole, hPole = cuts[j + 1].pole;
      var mid;
      if (!isFinite(l) && !isFinite(h)) mid = 0;
      else if (!isFinite(l)) mid = h - Math.max(1, Math.abs(h) * 0.1);
      else if (!isFinite(h)) mid = l + Math.max(1, Math.abs(l) * 0.1);
      else mid = (l + h) / 2;
      var val;
      try { val = f(mid); } catch (e) { continue; }
      if (!isFinite(val)) continue;
      if (cmpSatisfies(node.op, val)) {
        intervals.push({
          lo: isFinite(l) ? l : null,
          hi: isFinite(h) ? h : null,
          loInc: isFinite(l) && inclBound && !lPole,
          hiInc: isFinite(h) && inclBound && !hPole,
        });
      }
    }
    // 孤立点解（例如 x^2 <= 0 → x = 0）
    var points = [];
    if ((node.op === ">=" || node.op === "<=") && !intervals.length) {
      uniq.forEach(function (r) {
        try { if (Math.abs(f(r)) < 1e-9) points.push(r); } catch (e) {}
      });
    }
    return { kind: "done", varName: v, intervals: intervals, roots: uniq, points: points, op: node.op };
  }

  function fmtSolution(res) {
    if (res.kind === "truth") return res.truth ? "成立" : "不成立";
    if (res.kind === "multi") return "暂不支持含多个未知数的不等式（" + res.vars.join(", ") + "）";
    if (res.kind !== "done") return "算不了";
    if (res.points && res.points.length && !res.intervals.length) {
      return res.varName + " = " + res.points.map(fmtNum).join(" 或 ");
    }
    var iv = res.intervals, v = res.varName;
    if (!iv.length) return "无解";
    if (iv.length === 1 && iv[0].lo === null && iv[0].hi === null) return "全体实数";
    if (res.op === "!=" && iv.length >= 1 && iv[0].lo === null && iv[iv.length - 1].hi === null) {
      var cover = true;
      for (var i = 0; i < iv.length - 1; i++) if (Math.abs(iv[i].hi - iv[i + 1].lo) > 1e-6) { cover = false; break; }
      if (cover) return v + " ≠ " + res.roots.map(fmtNum).join(", ");
    }
    var parts = iv.map(function (it) {
      if (it.lo === null) return v + (it.hiInc ? " ≤ " : " < ") + fmtNum(it.hi);
      if (it.hi === null) return v + (it.loInc ? " ≥ " : " > ") + fmtNum(it.lo);
      return fmtNum(it.lo) + (it.loInc ? " ≤ " : " < ") + v + (it.hiInc ? " ≤ " : " < ") + fmtNum(it.hi);
    });
    if (parts.length > 4) {
      return parts.slice(0, 3).join(" 或 ") + " …（共 " + parts.length + " 段，范围 [-100,100]）";
    }
    return parts.join(" 或 ");
  }

  function renderSystem(eqs) {
    var rows = eqs.map(function (e) {
      return '<span class="mx-sys-row">' + render(e.left, 0) + ' <span class="mx-op">=</span> ' + render(e.right, 0) + "</span>";
    }).join("");
    var size = (1.6 + eqs.length * 0.85).toFixed(2);
    return '<span class="mx-sys"><span class="mx-brace" style="font-size:' + size + 'em">{</span>' +
      '<span class="mx-sys-body">' + rows + "</span></span>";
  }

  return {
    tokenize: tokenize, parse: parse, parseEquation: parseEquation,
    parseSystem: parseSystem, solveSystem: solveSystem, renderSystem: renderSystem,
    solveInequality: solveInequality, fmtSolution: fmtSolution,
    evaluate: evalNode, diff: differentiate, simplify: simplify,
    render: render, preview: preview, solve: solve, fmtNum: fmtNum, CONSTS: CONSTS,
  };
})();
if (typeof module !== "undefined") module.exports = MathX;
