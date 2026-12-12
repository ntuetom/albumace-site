// The home page's script: plays the two phone demos, fades in content as it scrolls into view, and
// lets the keyboard scroll the film strip.
//
// Each demo is a list of steps. A step has three parts: enter() sets the phone to how it looks
// when the step starts, run() animates it, and still() shows a single frame for people who prefer
// reduced motion. Everything moves with the Web Animations API, so pausing a demo just pauses its
// animations, and jumping to a step cancels them and calls enter().
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function $(root, selector) { return root.querySelector(selector); }
  function $$(root, selector) { return Array.prototype.slice.call(root.querySelectorAll(selector)); }

  function setText(root, selector, text) {
    $$(root, selector).forEach(function (el) { el.textContent = text; });
  }

  function abortError() {
    return new DOMException("The demo moved on", "AbortError");
  }

  // Animations this file started. CSS ones, like the caption's fade-in and transitions, are left
  // alone when a demo pauses or stops.
  function isScripted(animation) {
    return !(window.CSSAnimation && animation instanceof CSSAnimation) &&
      !(window.CSSTransition && animation instanceof CSSTransition);
  }

  // One playthrough of a demo. When the demo jumps or restarts, the old run stops at its next
  // await because it's no longer the current generation.
  function Run(demo, generation) {
    this.demo = demo;
    this.generation = generation;
  }

  Run.prototype.check = function () {
    if (this.demo.generation !== this.generation) throw abortError();
  };

  Run.prototype.animate = function (el, keyframes, options) {
    this.check();
    var opts = Object.assign({ duration: 400, easing: "ease", fill: "forwards" }, options);
    var animation = el.animate(keyframes, opts);
    if (this.demo.paused) animation.pause();
    var self = this;
    return animation.finished.then(function () {
      self.check();
      try { animation.commitStyles(); } catch (e) {}
      animation.cancel();
    });
  };

  Run.prototype.wait = function (ms) {
    this.check();
    var animation = this.demo.clock.animate(null, { duration: ms });
    if (this.demo.paused) animation.pause();
    var self = this;
    return animation.finished.then(function () { self.check(); });
  };

  // Center of an element in the phone screen's coordinates.
  function center(screen, el) {
    var s = screen.getBoundingClientRect();
    var r = el.getBoundingClientRect();
    return { x: r.left - s.left + r.width / 2, y: r.top - s.top + r.height / 2 };
  }

  function at(point, scale) {
    return "translate(" + point.x + "px, " + point.y + "px) scale(" + (scale || 1) + ")";
  }

  // A finger tapping an element: the touch dot appears, presses, and lifts.
  function tap(run, touch, screen, el) {
    var p = center(screen, el);
    return run.animate(touch, [
      { opacity: 0, transform: at(p, 1.4) },
      { opacity: 1, transform: at(p, 1) }
    ], { duration: 260, easing: "ease-out" }).then(function () {
      return Promise.all([
        run.animate(touch, [
          { transform: at(p, 1) }, { transform: at(p, 0.8) }, { transform: at(p, 1) }
        ], { duration: 260 }),
        run.animate(el, [{ opacity: 1 }, { opacity: 0.55 }, { opacity: 1 }], { duration: 260 })
      ]);
    }).then(function () {
      return run.animate(touch, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, delay: 60 });
    });
  }

  function fadeIn(run, el, duration) {
    el.style.visibility = "visible";
    return run.animate(el, [{ opacity: 0 }, { opacity: 1 }], { duration: duration || 220 });
  }

  function fadeOut(run, el, duration) {
    return run.animate(el, [{ opacity: 1 }, { opacity: 0 }], { duration: duration || 200 }).then(function () {
      el.style.visibility = "hidden";
    });
  }

  // Swipe cleanup: circle a shaky night shot and, by mistake, a kitten; keep the corgi; restore
  // the kitten from the Review Bin; delete the rest.
  function swipeScene(section) {
    var screen = $(section, ".phone-screen");
    var touch = $(section, ".touch");
    var swipe = $(section, '[data-screen="swipe"]');
    var bin = $(section, '[data-screen="bin"]');
    var cards = $$(section, ".card");
    var binLabel = $(section, ".decision-bin");
    var keepLabel = $(section, ".decision-keep");
    var undo = $(section, ".ctl-undo");
    var kitten = $(section, '[data-cell="kitten"]');
    var night = $(section, '[data-cell="night"]');
    var alertLayer = $(section, ".alert-layer");
    var alertBox = $(section, ".ios-alert");
    var sheetLayer = $(section, ".sheet-layer");
    var scrim = $(section, ".sheet-scrim");
    var sheet = $(section, ".result-sheet");
    var total = 48;
    var behind = "translateY(3.6cqw) scale(0.94)";
    // A pencil mark's dash offset: 1.02 hides it (see .mark in home.css), 0 draws it in full.
    var hidden = 1.02;

    function frameLabel(n) { return ("00" + n).slice(-3); }

    // pos is the frame number on top of the deck; binned and kept count this visit's swipes.
    function setCounts(pos, binned, kept) {
      setText(section, "[data-pos]", frameLabel(pos));
      setText(section, "[data-binned]", binned);
      setText(section, "[data-kept]", kept);
      $(section, "[data-progress]").style.setProperty("--p", (pos - 1) / total);
      undo.classList.toggle("is-enabled", binned + kept > 0);
    }

    function layoutCards(top) {
      cards.forEach(function (card, i) {
        var rel = i - top;
        card.style.transform = rel < 0 ? "translateX(-160cqw)" : rel === 0 ? "none" : behind;
        card.style.opacity = rel < 0 || rel > 1 ? "0" : "1";
        card.style.zIndex = String(10 - Math.abs(rel));
        $$(card, ".mark").forEach(function (el) { el.style.strokeDashoffset = ""; });
        $(card, ".zoom-hint").style.opacity = rel === 0 ? "1" : "0";
      });
      binLabel.style.opacity = "0";
      keepLabel.style.opacity = "0";
    }

    function showScreen(name) {
      swipe.style.transform = name === "swipe" ? "none" : "translateX(-30%)";
      bin.style.transform = name === "bin" ? "none" : "translateX(100%)";
    }

    function setBinCount(count) {
      setText(section, "[data-bin-count]", count);
      setText(section, "[data-bin-noun]", count === 1 ? "item" : "items");
      setText(section, "[data-bin-size]", count === 2 ? "4.5 MB" : "1.8 MB");
    }

    function setBin(withKitten) {
      [kitten, night].forEach(function (cell) {
        cell.style.transform = "";
        cell.style.opacity = "";
        $(cell, ".pen").style.strokeDashoffset = "";
      });
      kitten.style.display = withKitten ? "" : "none";
      setBinCount(withKitten ? 2 : 1);
    }

    function hideOverlays() {
      alertLayer.style.opacity = "0";
      alertLayer.style.visibility = "hidden";
      alertBox.style.transform = "";
      sheetLayer.style.visibility = "hidden";
      scrim.style.opacity = "0";
      sheet.style.transform = "translateY(100%)";
      touch.style.opacity = "0";
      setText(section, "[data-result-size]", "1.8");
    }

    function setup(top, pos, binned, kept, screenName, withKitten) {
      showScreen(screenName);
      layoutCards(top);
      setCounts(pos, binned, kept);
      setBin(withKitten);
      hideOverlays();
    }

    // Drags the top card with a finger, drawing the pencil mark as it goes, then flings it off
    // screen like the app does.
    function swipeCard(run, index, toBin, quick) {
      var card = cards[index];
      var next = cards[index + 1];
      var after = cards[index + 2];
      var sign = toBin ? -1 : 1;
      var mark = $(card, toBin ? ".mark-circle" : ".mark-check");
      var label = toBin ? binLabel : keepLabel;
      var unit = screen.clientWidth / 100;
      var dragX = sign * 34;
      var dragMs = quick ? 420 : 760;
      var held = "translate(" + dragX + "cqw, 1.5cqw) rotate(" + sign * 6 + "deg)";
      var start = center(screen, card);
      start.y += card.offsetHeight * 0.08;
      var end = { x: start.x + dragX * unit, y: start.y + 1.5 * unit };
      var ease = "cubic-bezier(0.3, 0.1, 0.3, 1)";

      return run.animate(touch, [
        { opacity: 0, transform: at(start, 1.3) },
        { opacity: 1, transform: at(start, 1) }
      ], { duration: 220, easing: "ease-out" }).then(function () {
        return Promise.all([
          run.animate(card, [{ transform: "none" }, { transform: held }], { duration: dragMs, easing: ease }),
          run.animate(touch, [{ transform: at(start) }, { transform: at(end) }], { duration: dragMs, easing: ease }),
          // The mark is complete a little before the finger stops: past the point of no return.
          run.animate(mark, [{ strokeDashoffset: hidden }, { strokeDashoffset: 0 }], { duration: dragMs * 0.8, easing: ease }),
          run.animate(label, [{ opacity: 0 }, { opacity: 1 }], { duration: dragMs * 0.8, easing: "linear" })
        ]);
      }).then(function () {
        var moves = [
          run.animate(card, [
            { transform: held },
            { transform: "translate(" + sign * 150 + "cqw, 4cqw) rotate(" + sign * 14 + "deg)" }
          ], { duration: 260, easing: "ease-in" }),
          run.animate(touch, [{ opacity: 1 }, { opacity: 0 }], { duration: 160 }),
          run.animate(label, [{ opacity: 1 }, { opacity: 0 }], { duration: 120 })
        ];
        if (next) {
          moves.push(run.animate(next, [{ transform: behind }, { transform: "none" }], {
            duration: 360, delay: 60, easing: "cubic-bezier(0.3, 1.35, 0.5, 1)"
          }));
          moves.push(run.animate($(next, ".zoom-hint"), [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 200 }));
        }
        if (after) {
          after.style.zIndex = "8";
          moves.push(run.animate(after, [
            { opacity: 0, transform: "translateY(3.6cqw) scale(0.88)" },
            { opacity: 1, transform: behind }
          ], { duration: 320, delay: 120 }));
        }
        return Promise.all(moves);
      }).then(function () {
        layoutCards(index + 1);
      });
    }

    function countUp(run, to) {
      var steps = 18;
      var chain = Promise.resolve();
      for (var i = 1; i <= steps; i++) {
        (function (k) {
          chain = chain.then(function () { return run.wait(45); }).then(function () {
            setText(section, "[data-result-size]", (to * k / steps).toFixed(1));
          });
        })(i);
      }
      return chain;
    }

    // A card held partway through a swipe, for the still frames.
    function hold(card, toBin) {
      var sign = toBin ? -1 : 1;
      card.style.transform = "translate(" + sign * 26 + "cqw, 1cqw) rotate(" + sign * 5 + "deg)";
      $(card, toBin ? ".mark-circle" : ".mark-check").style.strokeDashoffset = "0";
      (toBin ? binLabel : keepLabel).style.opacity = "1";
    }

    var steps = [
      {
        // Swipe left: a shaky night shot, then the kitten (the "mistake").
        enter: function () { setup(0, 13, 0, 0, "swipe", true); },
        run: function (run) {
          return run.wait(500)
            .then(function () { return swipeCard(run, 0, true, false); })
            .then(function () { setCounts(14, 1, 0); return run.wait(380); })
            .then(function () { return swipeCard(run, 1, true, true); })
            .then(function () { setCounts(15, 2, 0); return run.wait(800); });
        },
        still: function () {
          setup(0, 13, 0, 0, "swipe", true);
          hold(cards[0], true);
        }
      },
      {
        // Swipe right: keep the corgi.
        enter: function () { setup(2, 15, 2, 0, "swipe", true); },
        run: function (run) {
          return run.wait(300)
            .then(function () { return swipeCard(run, 2, false, false); })
            .then(function () { setCounts(16, 2, 1); return run.wait(900); });
        },
        still: function () {
          setup(2, 15, 2, 0, "swipe", true);
          hold(cards[2], false);
        }
      },
      {
        // Open the Review Bin and tap the kitten to restore it.
        enter: function () { setup(3, 16, 2, 1, "swipe", true); },
        run: function (run) {
          var push = { duration: 480, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" };
          return Promise.all([
            run.animate(swipe, [{ transform: "none" }, { transform: "translateX(-30%)" }], push),
            run.animate(bin, [{ transform: "translateX(100%)" }, { transform: "none" }], push)
          ]).then(function () {
            return run.wait(700);
          }).then(function () {
            return tap(run, touch, screen, kitten);
          }).then(function () {
            // The circle comes off first, then the photo leaves the Review Bin.
            return run.animate($(kitten, ".pen"), [{ strokeDashoffset: 0 }, { strokeDashoffset: hidden }], {
              duration: 320, easing: "ease-in"
            });
          }).then(function () {
            var before = night.getBoundingClientRect();
            return run.animate(kitten, [
              { opacity: 1, transform: "none" },
              { opacity: 0, transform: "scale(0.6)" }
            ], { duration: 240, easing: "ease-in" }).then(function () {
              kitten.style.display = "none";
              setBinCount(1);
              var after = night.getBoundingClientRect();
              var dx = before.left - after.left;
              return run.animate(night, [
                { transform: "translateX(" + dx + "px)" },
                { transform: "none" }
              ], { duration: 320, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
            });
          }).then(function () {
            return run.wait(900);
          });
        },
        still: function () {
          setup(3, 16, 2, 1, "bin", true);
          var p = center(screen, kitten);
          touch.style.transform = at(p);
          touch.style.opacity = "1";
        }
      },
      {
        // Delete: iOS asks, then the result sheet counts up what was freed.
        enter: function () { setup(3, 16, 2, 1, "bin", false); },
        run: function (run) {
          return run.wait(400).then(function () {
            return tap(run, touch, screen, $(section, "[data-delete]"));
          }).then(function () {
            return Promise.all([
              fadeIn(run, alertLayer, 200),
              run.animate(alertBox, [
                { opacity: 0, transform: "scale(1.15)" },
                { opacity: 1, transform: "none" }
              ], { duration: 280, easing: "ease-out" })
            ]);
          }).then(function () {
            return run.wait(900);
          }).then(function () {
            return tap(run, touch, screen, $(section, "[data-confirm]"));
          }).then(function () {
            return fadeOut(run, alertLayer, 200);
          }).then(function () {
            setText(section, "[data-result-size]", "0.0");
            sheetLayer.style.visibility = "visible";
            return Promise.all([
              run.animate(scrim, [{ opacity: 0 }, { opacity: 1 }], { duration: 260 }),
              run.animate(sheet, [{ transform: "translateY(100%)" }, { transform: "none" }], {
                duration: 460, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)"
              })
            ]);
          }).then(function () {
            return countUp(run, 1.8);
          }).then(function () {
            return run.wait(2600);
          });
        },
        still: function () {
          setup(3, 16, 2, 1, "bin", false);
          sheetLayer.style.visibility = "visible";
          scrim.style.opacity = "1";
          sheet.style.transform = "none";
        }
      }
    ];

    return { steps: steps };
  }

  // Similar photos: the scan finds two groups; the best of each is checked and the rest circled,
  // except a favorite; then the circled photos go to the Review Bin in one tap.
  function similarScene(section) {
    var screen = $(section, ".phone-screen");
    var touch = $(section, ".touch");
    var scan = $(section, "[data-scan]");
    var fill = $(section, "[data-scan-fill]");
    var head = $(section, "[data-head]");
    var groups = $$(section, ".group");
    var cells = $$(section, ".cell");
    var picks = cells.filter(function (cell) { return cell.hasAttribute("data-pick"); });
    var bests = cells.filter(function (cell) { return cell.hasAttribute("data-best"); });
    var favorite = $(section, ".fav");
    var bar = $(section, ".move-bar");
    var moveButton = $(section, "[data-move]");
    var scanned = 640;
    var library = 4026;
    var hidden = 1.02;
    var pickedMB = picks.reduce(function (sum, cell) { return sum + parseFloat(cell.dataset.mb); }, 0);

    function setScan(count) {
      setText(section, "[data-scan-count]", count.toLocaleString("en-US"));
      fill.style.setProperty("--p", count / library);
    }

    // "Can Free Up": what the circled photos add up to.
    function setFree(mb) {
      setText(section, "[data-free]", mb.toFixed(1));
    }

    function setGroupCount(count) {
      setText(section, "[data-group-count]", count);
      setText(section, "[data-group-noun]", count === 1 ? "group" : "groups");
    }

    // "Circled 3 / 4", in amber once anything is circled.
    function setCircled(group, circled, total) {
      setText(group, "[data-sel]", circled);
      if (total !== undefined) setText(group, "[data-total]", total);
      $(group, ".group-head small").classList.toggle("is-circled", circled > 0);
    }

    function groupOf(cell) {
      return groups[0].contains(cell) ? groups[0] : groups[1];
    }

    // stage: "scanning", "found", "ranked" or "moved".
    function setup(stage) {
      var ranked = stage === "ranked";
      var moved = stage === "moved";
      scan.style.display = stage === "scanning" ? "" : "none";
      scan.style.height = "";
      scan.style.opacity = "";
      setScan(scanned);
      head.style.display = stage === "scanning" ? "none" : "";
      head.style.opacity = "";
      groups.forEach(function (group) {
        group.style.display = stage === "scanning" ? "none" : "";
        group.style.opacity = "";
        group.style.transform = "";
        group.style.height = "";
        group.style.marginTop = "";
      });
      if (moved) groups[0].style.display = "none";
      cells.forEach(function (cell) {
        var isPick = cell.hasAttribute("data-pick");
        cell.style.display = moved && isPick ? "none" : "";
        cell.style.opacity = "";
        cell.style.transform = "";
        cell.classList.toggle("is-picked", ranked && isPick);
        cell.classList.toggle("is-best", (ranked || moved) && cell.hasAttribute("data-best"));
        $$(cell, ".mark, .best-frame").forEach(function (el) {
          el.style.strokeDashoffset = "";
          el.style.opacity = "";
        });
      });
      setCircled(groups[0], ranked ? 3 : 0);
      setCircled(groups[1], ranked ? 1 : 0, moved ? 2 : 3);
      setFree(ranked ? pickedMB : 0);
      setGroupCount(moved ? 1 : 2);
      favorite.style.transform = "";
      bar.style.transform = ranked ? "none" : "translateY(110%)";
      touch.style.opacity = "0";
    }

    function showGroup(run, group) {
      group.style.display = "";
      var groupCells = $$(group, ".cell");
      groupCells.forEach(function (cell) { cell.style.opacity = "0"; });
      return Promise.all([
        run.animate(group, [
          { opacity: 0, transform: "translateY(5cqw)" },
          { opacity: 1, transform: "none" }
        ], { duration: 360, easing: "ease-out" })
      ].concat(groupCells.map(function (cell, i) {
        return run.animate(cell, [
          { opacity: 0, transform: "scale(0.7)" },
          { opacity: 1, transform: "none" }
        ], { duration: 280, delay: 140 + i * 90, easing: "cubic-bezier(0.3, 1.3, 0.5, 1)" });
      })));
    }

    // Shrinks an element's height to nothing, taking the space above it too.
    function collapse(run, el) {
      var style = getComputedStyle(el);
      el.style.overflow = "hidden";
      return run.animate(el, [
        { height: el.offsetHeight + "px", marginTop: style.marginTop, paddingBottom: style.paddingBottom, opacity: 1 },
        { height: "0px", marginTop: "0px", paddingBottom: "0px", opacity: 0 }
      ], { duration: 320, easing: "ease-in-out" }).then(function () {
        el.style.display = "none";
        el.style.overflow = "";
        el.style.paddingBottom = "";
      });
    }

    function draw(run, mark, duration) {
      return run.animate(mark, [{ strokeDashoffset: hidden }, { strokeDashoffset: 0 }], {
        duration: duration, easing: "ease-out"
      });
    }

    // Counts the big number from one size to another.
    function countFree(run, from, to, duration) {
      var ticks = 10;
      var chain = Promise.resolve();
      for (var k = 1; k <= ticks; k++) {
        (function (k) {
          chain = chain.then(function () { return run.wait(duration / ticks); }).then(function () {
            setFree(from + (to - from) * k / ticks);
          });
        })(k);
      }
      return chain;
    }

    var steps = [
      {
        // Like the app, groups show up while the scan is still going.
        enter: function () { setup("scanning"); },
        run: function (run) {
          var counting = run.wait(300);
          for (var i = 1; i <= 18; i++) {
            (function (k) {
              counting = counting.then(function () { return run.wait(110); }).then(function () {
                setScan(Math.round(scanned + (library - scanned) * k / 18));
              });
            })(i);
          }
          var grouping = run.wait(700)
            .then(function () {
              head.style.display = "";
              return Promise.all([
                run.animate(head, [{ opacity: 0 }, { opacity: 1 }], { duration: 300 }),
                showGroup(run, groups[0])
              ]);
            })
            .then(function () { return run.wait(400); })
            .then(function () { return showGroup(run, groups[1]); });
          return Promise.all([counting, grouping])
            .then(function () { return run.wait(400); })
            .then(function () { return collapse(run, scan); })
            .then(function () { return run.wait(1000); });
        },
        still: function () { setup("found"); }
      },
      {
        enter: function () { setup("found"); },
        run: function (run) {
          return run.wait(400).then(function () {
            return Promise.all(bests.map(function (cell, i) {
              return run.wait(i * 200).then(function () {
                var drawn = Promise.all([
                  run.animate($(cell, ".best-frame"), [{ opacity: 0 }, { opacity: 1 }], { duration: 240 }),
                  draw(run, $(cell, ".mark-best"), 360)
                ]);
                cell.classList.add("is-best");
                return drawn;
              });
            }));
          }).then(function () {
            return run.wait(450);
          }).then(function () {
            var chain = Promise.resolve();
            var circled = [0, 0];
            var free = 0;
            picks.forEach(function (cell) {
              chain = chain.then(function () {
                var drawn = draw(run, $(cell, ".mark-pick"), 340);
                cell.classList.add("is-picked");
                var g = groups.indexOf(groupOf(cell));
                circled[g] += 1;
                setCircled(groups[g], circled[g]);
                var from = free;
                free += parseFloat(cell.dataset.mb);
                return Promise.all([drawn, countFree(run, from, free, 300)]);
              }).then(function () { return run.wait(90); });
            });
            return chain;
          }).then(function () {
            return Promise.all([
              run.animate(favorite, [
                { transform: "scale(1)" }, { transform: "scale(1.45)" }, { transform: "scale(1)" }, { transform: "scale(1.3)" }, { transform: "scale(1)" }
              ], { duration: 800 }),
              run.animate(bar, [{ transform: "translateY(110%)" }, { transform: "none" }], {
                duration: 420, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)"
              })
            ]);
          }).then(function () {
            return run.wait(1100);
          });
        },
        still: function () { setup("ranked"); }
      },
      {
        enter: function () { setup("ranked"); },
        run: function (run) {
          return run.wait(400).then(function () {
            return tap(run, touch, screen, moveButton);
          }).then(function () {
            return Promise.all(picks.map(function (cell, i) {
              return run.animate(cell, [
                { opacity: 1, transform: "none" },
                { opacity: 0, transform: "translateY(6cqw) scale(0.4)" }
              ], { duration: 300, delay: i * 70, easing: "ease-in" });
            }).concat([
              run.animate(bar, [{ transform: "none" }, { transform: "translateY(110%)" }], {
                duration: 320, delay: 200, easing: "ease-in"
              }),
              countFree(run, pickedMB, 0, 400)
            ]));
          }).then(function () {
            picks.forEach(function (cell) {
              cell.style.display = "none";
              cell.classList.remove("is-picked");
            });
            setCircled(groups[0], 0);
            setCircled(groups[1], 0, 2);
            return collapse(run, groups[0]);
          }).then(function () {
            setGroupCount(1);
            return run.wait(2000);
          });
        },
        still: function () { setup("moved"); }
      }
    ];

    return { steps: steps };
  }

  function Demo(section, scene) {
    this.section = section;
    this.steps = scene.steps;
    this.stage = $(section, ".stage");
    this.stepButtons = $$(section, ".step");
    this.toggle = $(section, ".demo-toggle");
    this.caption = $(section, ".demo-caption");
    this.clock = document.createElement("span");
    this.clock.hidden = true;
    section.appendChild(this.clock);
    this.generation = 0;
    this.current = 0;
    this.started = false;
    this.paused = false;
    this.userPaused = false;
    this.onScreen = false;

    var self = this;
    this.stepButtons.forEach(function (button, i) {
      button.addEventListener("click", function () { self.jump(i); });
    });

    if (reduceMotion) {
      section.dataset.static = "";
      this.show(0);
      return;
    }

    this.steps[0].enter();
    this.setActive(0);
    this.toggle.addEventListener("click", function () { self.setUserPaused(!self.userPaused); });
    new IntersectionObserver(function (entries) {
      self.onScreen = entries[0].isIntersecting;
      self.update();
    }, { threshold: 0.35 }).observe($(section, ".phone"));
    document.addEventListener("visibilitychange", function () { self.update(); });
  }

  Demo.prototype.setActive = function (i) {
    this.current = i;
    this.stepButtons.forEach(function (button, k) {
      if (k === i) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    });
    if (this.caption.dataset.step !== String(i)) {
      this.caption.dataset.step = String(i);
      this.caption.innerHTML = '<span class="step-num">' + $(this.stepButtons[i], ".step-num").textContent +
        "</span><span>" + $(this.stepButtons[i], "strong").innerHTML + "</span>";
    }
  };

  // Reduced motion: one still frame per step.
  Demo.prototype.show = function (i) {
    this.steps[i].still();
    this.setActive(i);
  };

  Demo.prototype.animations = function () {
    return this.section.getAnimations({ subtree: true });
  };

  Demo.prototype.stop = function () {
    this.generation += 1;
    this.animations().filter(isScripted).forEach(function (a) { a.cancel(); });
  };

  Demo.prototype.play = function (from) {
    var self = this;
    var run = new Run(this, ++this.generation);
    var steps = this.steps;
    this.started = true;
    this.paused = false;
    steps[from].enter();

    function playStep(i) {
      self.setActive(i);
      return steps[i].run(run).then(function () {
        if (i + 1 < steps.length) return playStep(i + 1);
        // Start over: fade the screen out, reset, and fade back in.
        return run.wait(400).then(function () {
          return run.animate(self.stage, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 });
        }).then(function () {
          steps[0].enter();
          self.setActive(0);
          return run.animate(self.stage, [{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
        }).then(function () {
          return playStep(0);
        });
      });
    }

    playStep(from).catch(function (error) {
      if (error.name !== "AbortError") console.error(error);
    });
  };

  Demo.prototype.jump = function (i) {
    if (reduceMotion) {
      this.show(i);
      return;
    }
    this.stop();
    this.stage.style.opacity = "";
    if (this.userPaused) this.setUserPaused(false, true);
    this.play(i);
    if (!this.shouldPlay()) this.pause();
  };

  Demo.prototype.shouldPlay = function () {
    return this.onScreen && !this.userPaused && document.visibilityState === "visible";
  };

  Demo.prototype.pause = function () {
    if (this.paused) return;
    this.paused = true;
    this.animations().filter(isScripted).forEach(function (a) { a.pause(); });
  };

  Demo.prototype.resume = function () {
    if (!this.paused) return;
    this.paused = false;
    this.animations().filter(isScripted).forEach(function (a) { a.play(); });
  };

  Demo.prototype.update = function () {
    if (!this.shouldPlay()) {
      this.pause();
    } else if (!this.started) {
      this.play(this.current);
    } else {
      this.resume();
    }
  };

  Demo.prototype.setUserPaused = function (paused, quiet) {
    this.userPaused = paused;
    this.toggle.setAttribute("aria-pressed", String(paused));
    if (!quiet) this.update();
  };

  // Fades in content below the fold as it scrolls into view.
  function revealOnScroll() {
    if (reduceMotion || !("IntersectionObserver" in window)) return;
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    $$(document, ".demo-head, .steps, .demo-phone, .feature-list li, .privacy-inner, .plan, .closing").forEach(function (el) {
      if (el.getBoundingClientRect().top > window.innerHeight) {
        el.classList.add("reveal");
        observer.observe(el);
      }
    });
  }

  // The arrow keys scroll the film strip once it has focus. It's only a tab stop while some of it is
  // out of view.
  function focusFilm() {
    var film = $(document, ".film-frames");
    if (!film || !("ResizeObserver" in window)) return;
    new ResizeObserver(function () {
      if (film.scrollWidth > film.clientWidth) film.tabIndex = 0;
      else film.removeAttribute("tabindex");
    }).observe(film);
  }

  var scenes = { swipe: swipeScene, similar: similarScene };
  $$(document, "[data-demo]").forEach(function (section) {
    var scene = scenes[section.dataset.demo];
    if (scene && section.animate) new Demo(section, scene(section));
  });
  revealOnScroll();
  focusFilm();
})();
