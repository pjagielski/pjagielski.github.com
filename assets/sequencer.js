// A sixteen-step drum machine for the front page. Every sound is synthesized with the
// Web Audio API on the spot, the way groovebox-java does it in Java: no samples are loaded.
// Nothing sounds until the visitor presses Play.
(function () {
  "use strict";

  var grid = document.getElementById("seq-grid");
  var playButton = document.getElementById("seq-play");
  if (!grid || !playButton) return;

  var STEPS = 16;
  var BPM = 112;
  var LOOKAHEAD_S = 0.12;
  var TICK_MS = 25;

  var tracks = [
    { id: "kick", label: "Kick", steps: [0, 3, 8, 10] },
    { id: "snare", label: "Snare", steps: [4, 12] },
    { id: "hat", label: "Hats", steps: [0, 2, 4, 6, 7, 8, 10, 12, 14, 15] }
  ];

  var pattern = tracks.map(function (track) {
    var row = new Array(STEPS).fill(false);
    track.steps.forEach(function (i) { row[i] = true; });
    return row;
  });

  var pads = [];

  tracks.forEach(function (track, t) {
    var label = document.createElement("span");
    label.className = "seq-label";
    label.textContent = track.label;
    grid.appendChild(label);
    pads[t] = [];
    for (var s = 0; s < STEPS; s++) {
      var pad = document.createElement("button");
      pad.type = "button";
      pad.className = "seq-pad step-" + s + (Math.floor(s / 4) % 2 ? " beat-odd" : "");
      pad.setAttribute("aria-label", track.label + ", step " + (s + 1));
      pad.setAttribute("aria-pressed", String(pattern[t][s]));
      pad.dataset.track = t;
      pad.dataset.step = s;
      grid.appendChild(pad);
      pads[t][s] = pad;
    }
  });

  grid.addEventListener("click", function (event) {
    var pad = event.target.closest(".seq-pad");
    if (!pad) return;
    var t = Number(pad.dataset.track);
    var s = Number(pad.dataset.step);
    pattern[t][s] = !pattern[t][s];
    pad.setAttribute("aria-pressed", String(pattern[t][s]));
    // A pad switched on while stopped plays once, so the visitor hears what they added.
    if (pattern[t][s] && !playing) {
      ensureAudio();
      voices[tracks[t].id](ctx.currentTime + 0.01);
    }
  });

  // Audio

  var ctx = null;
  var out = null;
  var noise = null;
  var voices = {};

  function ensureAudio() {
    if (ctx) {
      if (ctx.state === "suspended") ctx.resume();
      return;
    }
    var AudioContext = window.AudioContext || window.webkitAudioContext;
    ctx = new AudioContext();

    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 4;
    out = ctx.createGain();
    out.gain.value = 0.7;
    out.connect(comp);
    comp.connect(ctx.destination);

    // One second of white noise, reused by the snare and the hats.
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    var data = noise.getChannelData(0);
    for (var i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    voices.kick = function (time) {
      var osc = ctx.createOscillator();
      var amp = ctx.createGain();
      osc.frequency.setValueAtTime(150, time);
      osc.frequency.exponentialRampToValueAtTime(45, time + 0.12);
      amp.gain.setValueAtTime(1, time);
      amp.gain.exponentialRampToValueAtTime(0.001, time + 0.4);
      osc.connect(amp).connect(out);
      osc.start(time);
      osc.stop(time + 0.42);
    };

    voices.snare = function (time) {
      var src = ctx.createBufferSource();
      src.buffer = noise;
      var hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 1200;
      var amp = ctx.createGain();
      amp.gain.setValueAtTime(0.55, time);
      amp.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
      src.connect(hp).connect(amp).connect(out);
      src.start(time);
      src.stop(time + 0.2);

      var body = ctx.createOscillator();
      body.type = "triangle";
      body.frequency.setValueAtTime(190, time);
      body.frequency.exponentialRampToValueAtTime(140, time + 0.08);
      var bodyAmp = ctx.createGain();
      bodyAmp.gain.setValueAtTime(0.5, time);
      bodyAmp.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
      body.connect(bodyAmp).connect(out);
      body.start(time);
      body.stop(time + 0.12);
    };

    voices.hat = function (time) {
      var src = ctx.createBufferSource();
      src.buffer = noise;
      var hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 7500;
      var amp = ctx.createGain();
      amp.gain.setValueAtTime(0.22, time);
      amp.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
      src.connect(hp).connect(amp).connect(out);
      src.start(time);
      src.stop(time + 0.06);
    };
  }

  // Scheduling: a timer looks a little ahead and books steps on the audio clock, so the beat
  // stays even when the page is busy. The playhead follows the booked times.

  var playing = false;
  var nextStep = 0;
  var nextTime = 0;
  var timer = null;
  var booked = [];
  var shown = -1;

  function stepSeconds() { return 60 / BPM / 4; }

  function schedule() {
    while (nextTime < ctx.currentTime + LOOKAHEAD_S) {
      for (var t = 0; t < tracks.length; t++) {
        if (pattern[t][nextStep]) voices[tracks[t].id](nextTime);
      }
      booked.push({ step: nextStep, time: nextTime });
      nextStep = (nextStep + 1) % STEPS;
      nextTime += stepSeconds();
    }
  }

  function showStep(step) {
    if (step === shown) return;
    for (var t = 0; t < tracks.length; t++) {
      if (shown >= 0) pads[t][shown].classList.remove("is-now");
      if (step >= 0) pads[t][step].classList.add("is-now");
    }
    shown = step;
  }

  function draw() {
    if (!playing) return;
    while (booked.length > 1 && booked[1].time <= ctx.currentTime) booked.shift();
    if (booked.length && booked[0].time <= ctx.currentTime) showStep(booked[0].step);
    requestAnimationFrame(draw);
  }

  function start() {
    ensureAudio();
    playing = true;
    nextStep = 0;
    nextTime = ctx.currentTime + 0.05;
    booked = [];
    schedule();
    timer = setInterval(schedule, TICK_MS);
    requestAnimationFrame(draw);
    playButton.setAttribute("aria-pressed", "true");
    playButton.querySelector(".seq-play-label").textContent = "Stop";
  }

  function stop() {
    playing = false;
    clearInterval(timer);
    showStep(-1);
    playButton.setAttribute("aria-pressed", "false");
    playButton.querySelector(".seq-play-label").textContent = "Play";
  }

  playButton.addEventListener("click", function () {
    if (playing) stop(); else start();
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && playing) stop();
  });
})();
