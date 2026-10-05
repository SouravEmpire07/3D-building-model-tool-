/**
 * The plan viewer's own chrome language.
 *
 * This is the one surface in the product where the artwork IS the page: the
 * plan fills the window and every control floats over it. So the viewer opts
 * out of the light `.panel` register used everywhere else and uses low-opacity
 * dark glass with thin, wide-tracked type — corners hold the chrome, the centre
 * stays clear. Nothing outside `components/site-plan/` may use these classes.
 *
 * It ships as a string injected once by SitePlanViewer inside a <style> tag
 * (the same trick FilterBar/UnitPopup already use) rather than a global
 * stylesheet, so the rest of the product's light surfaces are untouched and
 * the rules die with the viewer.
 */
export const PLAN_CHROME_CSS = `
.plan-glass {
  background: rgba(11, 15, 20, 0.52);
  border: 1px solid rgba(255, 255, 255, 0.10);
  border-radius: 12px;
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.06), 0 18px 50px rgba(0,0,0,0.45);
  backdrop-filter: blur(16px) saturate(130%);
  -webkit-backdrop-filter: blur(16px) saturate(130%);
  color: rgba(255, 255, 255, 0.92);
}
.plan-glass-strong { background: rgba(9, 12, 17, 0.86); }

.plan-hd {
  font-size: 9px; font-weight: 500; letter-spacing: 0.22em;
  text-transform: uppercase; color: rgba(255,255,255,0.46);
}
.plan-dim { color: rgba(255,255,255,0.58); }
.plan-strong { color: #fff; }

.plan-btn {
  color: rgba(255,255,255,0.82);
  border-radius: 9px;
  transition: background .15s ease, color .15s ease;
}
.plan-btn:hover { background: rgba(255,255,255,0.10); color: #fff; }
.plan-btn[aria-pressed="true"] { background: rgba(255,255,255,0.15); color: #fff; }

.plan-chip {
  display: inline-flex; align-items: center; gap: 7px;
  border: 1px solid rgba(255,255,255,0.16);
  border-radius: 8px; background: transparent;
  color: rgba(255,255,255,0.74);
  transition: background .15s ease, border-color .15s ease, color .15s ease;
}
.plan-chip:hover { background: rgba(255,255,255,0.09); color: #fff; }
.plan-chip[aria-pressed="true"] {
  background: rgba(255,255,255,0.16); border-color: rgba(255,255,255,0.34); color: #fff;
}

.plan-rule { background: rgba(255,255,255,0.12); }

/* Every control on this surface sits on near-black, where the UA's default
   near-black focus ring is invisible. One light ring for all of them. */
.plan-glass:focus-visible,
.plan-glass button:focus-visible,
.plan-glass a:focus-visible,
.plan-glass input:focus-visible {
  outline: 1px solid rgba(255,255,255,0.8);
  outline-offset: 2px;
  border-radius: 8px;
}

.plan-scroll { scrollbar-width: none; -ms-overflow-style: none; }
.plan-scroll::-webkit-scrollbar { width: 0; height: 0; }
`;
