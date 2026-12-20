// Links that leave the site open in a new tab, so the page stays where the reader left it.
// This covers the posts too, whose links come from Markdown and carry no target of their own.
(function () {
  "use strict";
  Array.prototype.forEach.call(document.links, function (link) {
    var external = /^https?:$/.test(link.protocol) && link.host !== window.location.host;
    if (!external) return;
    link.target = "_blank";
    link.rel = "noopener";
  });
})();
