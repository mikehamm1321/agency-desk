/*
 * Agency Desk ballpark price calculator, for an agency's own website. One tag where the calculator should appear:
 *   <script src="https://<app>/embed/quote.js" data-office="demo" data-lang="es" async></script>
 * Optional: data-type="auto" (start on one line), data-target="#some-id" (put it inside that element instead).
 * It inserts an iframe of /q/<office>?embed=1 and sizes it from the calculator's height messages, which it accepts
 * only from this script's own origin and from that iframe. The page never reads anything from the host site.
 */
(function () {
  "use strict";
  var HEIGHT = "agency-desk:quote-height";
  var TOP = "agency-desk:quote-top";
  var script = document.currentScript;
  if (!script || !script.src) return;
  var origin = new URL(script.src).origin;
  var office = (script.getAttribute("data-office") || "").trim();
  if (!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(office)) return;
  var lang = script.getAttribute("data-lang") === "es" ? "es" : "en";
  var type = script.getAttribute("data-type");

  var src = origin + "/q/" + encodeURIComponent(office) + "?embed=1&lang=" + lang;
  if (type && /^[a-z]{2,8}$/.test(type)) src += "&type=" + type;

  var frame = document.createElement("iframe");
  frame.src = src;
  frame.title = lang === "es" ? "Calculadora de precio de seguro" : "Insurance price calculator";
  frame.setAttribute("data-agency-desk-quote", office);
  frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
  frame.style.cssText = "display:block;width:100%;max-width:100%;border:0;min-height:480px;height:720px;overflow:hidden;color-scheme:normal";

  var target = script.getAttribute("data-target");
  var host = target ? document.querySelector(target) : null;
  if (host) host.appendChild(frame);
  else script.parentNode.insertBefore(frame, script.nextSibling);

  window.addEventListener("message", function (e) {
    if (e.origin !== origin || e.source !== frame.contentWindow) return;
    var d = e.data;
    if (!d || typeof d !== "object") return;
    if (d.type === HEIGHT && typeof d.height === "number" && isFinite(d.height)) {
      var h = Math.max(200, Math.min(Math.ceil(d.height), 20000));
      frame.style.minHeight = "0";
      frame.style.height = h + "px";
    } else if (d.type === TOP) {
      if (frame.getBoundingClientRect().top < 0) frame.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  });
})();
