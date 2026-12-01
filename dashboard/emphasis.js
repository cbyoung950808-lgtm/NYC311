/* Reading emphasis (2026-12-01).
   1. Splits each card's "read" sentence block at its tags (확인된 사실 / 가능한 설명 / 추가 확인 필요 / 주의) into separate
      boxes, so the confirmed finding reads as a highlighted conclusion and the caution as a warning.
   2. Bolds numbers that carry a unit (22,793건, +10%, 1.5시간, ×1.6 ...) inside conclusion text, so the eye lands on them.
   Works on whatever app.js / relations.js / events.js render, through a MutationObserver. Changes only presentation. */
(function () {
  "use strict";
  const KIND = { fact: "rd-fact", maybe: "rd-maybe", check: "rd-check", warn: "rd-warn" };

  function splitRead(el) {
    if (el.dataset.rd) return;
    el.dataset.rd = "1";
    const nodes = [...el.childNodes];
    if (!nodes.some(n => n.nodeType === 1 && n.classList.contains("tag"))) return;
    let box = null;
    const open = cls => { box = document.createElement("p"); box.className = "rd " + cls; el.appendChild(box); };
    nodes.forEach(n => {
      if (n.nodeType === 1 && n.classList.contains("tag")) {
        const k = Object.keys(KIND).find(c => n.classList.contains(c));
        open(KIND[k] || "rd-plain");
      } else if (!box) {
        if (n.nodeType === 3 && !n.textContent.trim()) return;
        open("rd-plain");
      }
      box.appendChild(n);
    });
  }

  // a number with a unit, or a ratio like ×1.6
  const NUM = /(?:[+\-−]?\d[\d,]*(?:\.\d+)?\s?(?:%p|%|건|시간|일|배|곳|명|개|통|세대|필지)|×\s?\d+(?:\.\d+)?)/g;
  const NUM_T = new RegExp(NUM.source); // non-global copy for test(): a /g regex keeps lastIndex between calls
  const SKIP = new Set(["STRONG", "B", "CODE", "A", "BUTTON", "SCRIPT", "STYLE", "SVG", "TEXT", "SELECT", "OPTION", "SUMMARY"]);
  function boldNumbers(root) {
    if (root.dataset.em) return;
    root.dataset.em = "1";
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(t) {
        for (let p = t.parentNode; p && p !== root; p = p.parentNode) if (SKIP.has(p.nodeName.toUpperCase()) || (p.classList && p.classList.contains("tag"))) return NodeFilter.FILTER_REJECT;
        return NUM_T.test(t.textContent) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    });
    const texts = []; while (walker.nextNode()) texts.push(walker.currentNode);
    texts.forEach(t => {
      const s = t.textContent; let last = 0, frag = document.createDocumentFragment(), hit = false;
      s.replace(NUM, (m, off) => {
        // a calendar date ("2월 24일", "22~23일") is not a finding
        const before = s.slice(Math.max(0, off - 4), off);
        if (/일$/.test(m) && /(월\s*|~\s*)$/.test(before)) return m;
        frag.appendChild(document.createTextNode(s.slice(last, off)));
        const b = document.createElement("strong"); b.className = "em"; b.textContent = m; frag.appendChild(b);
        last = off + m.length; hit = true; return m;
      });
      if (!hit) return;
      frag.appendChild(document.createTextNode(s.slice(last)));
      t.parentNode.replaceChild(frag, t);
    });
  }

  const EMPH = ".cq.ans, .rd-fact, .callout, .agline, .scard p, .finding p, .sprop li, .story .flow, .story-next p";
  function run() {
    document.querySelectorAll(".read").forEach(splitRead);
    document.querySelectorAll(EMPH).forEach(boldNumbers);
  }
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; run(); }); };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  run();
})();
