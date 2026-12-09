(function () {
  var videos = document.querySelectorAll("video");
  if (!videos.length) return;

  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }

  function playSafe(v) {
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
  }

  function loadVideo(v) {
    if (v.dataset.src && !v.getAttribute("src")) {
      v.src = v.dataset.src;
      v.load();
    }
  }

  if (!("IntersectionObserver" in window)) {
    videos.forEach(function (v) {
      loadVideo(v);
      playSafe(v);
    });
    return;
  }

  // Load video source ~350px before entering the viewport
  var loadObserver = new IntersectionObserver(
    function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var v = entry.target;
        loadVideo(v);
        playSafe(v);
        loadObserver.unobserve(v);
      });
    },
    { rootMargin: "350px 0px" }
  );

  // Pause off-screen loaded videos to save mobile battery/CPU, resume when visible
  var playObserver = new IntersectionObserver(
    function (entries) {
      entries.forEach(function (entry) {
        var v = entry.target;
        if (!v.getAttribute("src")) return;
        if (entry.isIntersecting) {
          playSafe(v);
        } else {
          v.pause();
        }
      });
    },
    { rootMargin: "100px 0px" }
  );

  videos.forEach(function (v) {
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    loadObserver.observe(v);
    playObserver.observe(v);
  });
})();
