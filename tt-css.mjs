// tt-css.mjs: the page's styles, scoped under .tt (and .tt-ctl for the title row's slot), so the rest of Studio is not restyled.
// Spacing (margin, padding, gap, offsets) uses 4 / 8 / 12 / 16 / 24 / 32 / 48 px only; any other number carries a comment on its line
// (tests/ux-rules.test.ts reads this file for that). Widths, heights, radii and font sizes are sizes, not spacing.
// The left edge is Studio's page column, copied from brain-view / SceneBar: the page adds no max-width and no margin of its own.
export const CSS = `
.tt,.tt-ctl{--fg:#e8e6df;--dim:#8a8a93;--panel:rgba(16,18,26,.92);--line:rgba(255,255,255,.09);--accent:#7cc4ff;--thumb:#2a2c35;--thumb-hover:#383b47;
 --c-learning:#7cc4ff;--c-retro:#f2b46d;--c-principle:#b69cff;--c-pattern:#6fd4a0;--c-other:#8a8a93;color:var(--fg);font:13.5px/1.45 -apple-system,system-ui,sans-serif}
.tt{container-type:inline-size;--edge:24px;--col:max(24px,calc((100% - 1200px) / 2 + 24px)); /* 1200 = PAGE_COLUMN, as SceneBar */
 position:absolute;inset:0;display:flex;flex-direction:column;gap:12px;padding:16px var(--edge) 16px var(--col);overflow:hidden;min-width:0}
.tt *,.tt-ctl *{box-sizing:border-box}
.tt > *{min-width:0}
.tt,.tt *,.tt-ctl *{scrollbar-width:thin;scrollbar-color:var(--thumb) transparent}
.tt ::-webkit-scrollbar{width:10px;height:10px;background:transparent}
.tt ::-webkit-scrollbar-track{background:transparent}
.tt ::-webkit-scrollbar-corner{background:transparent}
.tt ::-webkit-scrollbar-thumb{background:var(--thumb);border-radius:8px;border:2px solid transparent;background-clip:content-box}
.tt ::-webkit-scrollbar-thumb:hover{background:var(--thumb-hover);background-clip:content-box}
.tt button,.tt input,.tt-ctl button,.tt-ctl input{font:inherit;color:inherit}
.tt button,.tt-ctl button,.tt svg.tl{cursor:pointer}
.tt button:disabled{cursor:default}
:is(.tt,.tt-ctl) :is(button,input,a,svg):focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.tt-ctl{display:flex;align-items:center;gap:8px;flex:1 1 auto;justify-content:flex-end;min-width:0}
.tt-search{display:flex;align-items:center;gap:8px;flex:1 1 360px;max-width:480px;min-width:0;height:32px;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:0 12px}
.tt-search:focus-within{border-color:rgba(124,196,255,.55)}
.tt > .tt-ctl{flex:none;width:100%;justify-content:stretch}.tt > .tt-ctl .tt-search{max-width:none;flex:1 1 auto}   /* in the page, on a narrow screen: a full-width row */
.tt-search input{background:none;border:0;outline:0;width:100%;min-width:0;text-overflow:ellipsis}
.tt-search kbd{flex:none;font:11px ui-monospace,monospace;color:var(--dim);border:1px solid var(--line);border-radius:4px;padding:0 4px}
.tt-seg{display:flex;flex:none;height:32px;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:4px;gap:4px}
.tt-seg button,.tt-btn{background:none;border:1px solid transparent;color:var(--dim);border-radius:4px;padding:0 12px;white-space:nowrap}
.tt-seg button:hover,.tt-btn:hover:not(:disabled){color:var(--fg)}.tt-seg button[aria-pressed=true]{background:rgba(124,196,255,.14);border-color:rgba(124,196,255,.45);color:var(--accent)}
.tt-btn{background:var(--panel);border:1px solid var(--line);color:var(--fg);height:32px;border-radius:8px}.tt-btn:disabled{opacity:.35}
.tt-btn.snd{display:inline-flex;align-items:center;justify-content:center;width:32px;padding:0}.tt-btn svg.ic{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.tt-btn.on{border-color:rgba(124,196,255,.55);color:var(--accent)}
.tt-btn.und{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tt-btn[hidden]{display:none}
.tt-tl{position:relative;flex:none;min-width:0}
.tt-scroll{overflow-x:auto;overflow-y:hidden;min-width:0;border-radius:8px}
.tt-inner{position:relative;width:100%}
.tt-tl svg.tl{display:block;width:100%;height:120px;shape-rendering:crispEdges;background:rgba(255,255,255,.02);border-radius:8px} /* 120: chart height, a size */
.tt-tl .bar{fill:var(--c-other)}.tt-tl .t-learning{fill:var(--c-learning)}.tt-tl .t-retro{fill:var(--c-retro)}.tt-tl .t-principle{fill:var(--c-principle)}.tt-tl .t-pattern{fill:var(--c-pattern)}
.tt-tl .base{stroke:var(--line);stroke-width:1;vector-effect:non-scaling-stroke}
.tt-tl .sel{fill:rgba(124,196,255,.2);stroke:var(--accent);stroke-width:1;vector-effect:non-scaling-stroke}.tt-tl .hov{fill:rgba(255,255,255,.1)}
.tt-tl .hit{fill:#ff6b6b}
.tt-months{position:relative;height:16px;font-size:10.5px;color:var(--dim);user-select:none}
.tt-months span{position:absolute;top:4px;left:8px;white-space:nowrap}.tt-months span[hidden]{display:none}
.tt-tip{position:absolute;pointer-events:none;z-index:3;top:8px;background:rgba(8,10,14,.95);border:1px solid var(--line);border-radius:8px;padding:8px 12px;font-size:12px;width:max-content;max-width:280px;font-variant-numeric:tabular-nums}
.tt-tip[hidden]{display:none}.tt-tip b{display:block;color:#fff}.tt-tip i{font-style:normal;color:var(--dim)}
.tt-tools{display:flex;align-items:center;justify-content:flex-start;gap:12px;margin-top:4px;min-width:0}
.tt-legend{display:flex;gap:12px;flex-wrap:wrap;font-size:11.5px;color:var(--dim);min-width:0;flex:1 1 0}
.tt-legend i,.chip i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:4px}
.tt-nav{display:flex;align-items:center;gap:8px;flex:none;flex-wrap:wrap;min-width:0}
.tt-day{font-size:20px;font-weight:600;letter-spacing:.01em;width:192px;text-align:center;font-variant-numeric:tabular-nums;white-space:nowrap} /* 192 = a fixed width: the buttons never move */
.tt-asof{flex:none;color:var(--dim);font-size:12.5px;min-height:48px;overflow-wrap:anywhere} /* 48 = two lines: the as-of line and the undated count */.tt-asof b{color:var(--fg);font-weight:600}.tt-asof span+span::before{content:" · ";color:var(--dim)}
.tt-main{flex:1 1 0;min-height:0;min-width:0;display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
.tt-main.has-q{grid-template-columns:minmax(0,440px) minmax(0,1fr)}
.tt-col{min-height:0;min-width:0;overflow:auto;overscroll-behavior:contain;background:rgba(255,255,255,.02);border:1px solid var(--line);border-radius:12px;padding:8px 12px}
.tt-col h3{margin:4px 0 8px;font-size:11.5px;font-weight:500;color:var(--dim);text-transform:uppercase;letter-spacing:.08em;display:flex;justify-content:space-between;gap:8px;min-width:0}
.tt-col h3 span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tt-col h3 span:last-child{flex:none;text-transform:none;letter-spacing:0}
.tt-grp{margin:16px 0 4px;font-weight:600;color:#c9c6bc;display:flex;gap:8px;align-items:baseline;min-width:0}.tt-grp small{flex:none;color:var(--dim);font-weight:400}
.row{display:flex;align-items:center;gap:8px;width:100%;min-width:0;text-align:left;background:none;border:1px solid transparent;border-bottom-color:rgba(255,255,255,.04);padding:4px 8px;border-radius:8px;min-height:32px}
.row:hover,.row[aria-current=true]{background:rgba(124,196,255,.09)}.row[aria-current=true]{border-color:rgba(124,196,255,.45)}
.row .ttl{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.row .tm,.row .proj{flex:none;color:var(--dim);font-size:12px;font-variant-numeric:tabular-nums}
.row .xn{flex:none;color:var(--dim);font-size:11px;line-height:16px;border:1px solid var(--line);border-radius:999px;padding:0 8px;font-variant-numeric:tabular-nums}
.row .proj{max-width:34%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hit-r{display:flex;align-items:center;gap:4px;min-width:0}.hit-r .row{flex:1 1 auto}.hit-r .go{flex:none;background:none;border:1px solid var(--line);border-radius:8px;color:var(--accent);font-size:12px;height:32px;padding:0 8px;font-variant-numeric:tabular-nums}
.hit-r .off{display:inline-flex;align-items:center;border-color:transparent;color:var(--dim)}
.chip{flex:none;display:inline-flex;align-items:center;font-size:11px;line-height:1;padding:4px 8px;border-radius:999px;border:1px solid color-mix(in srgb,var(--c) 45%,transparent);background:color-mix(in srgb,var(--c) 14%,transparent);color:var(--fg);width:80px;justify-content:flex-start} /* 80: one width for every type, so titles line up */
.chip{--c:var(--c-other)}.chip.learning{--c:var(--c-learning)}.chip.retro{--c:var(--c-retro)}.chip.principle{--c:var(--c-principle)}.chip.pattern{--c:var(--c-pattern)}.chip i{background:var(--c)}
.tt-state{padding:24px 12px;color:var(--dim);text-align:center;overflow-wrap:anywhere}.tt-state b{display:block;color:var(--fg);font-weight:600;margin-bottom:4px}.tt-state .tt-btn{margin-top:12px}
.tt-note{padding:8px 12px;color:var(--dim);text-align:center}.stale{opacity:.5}
.sk{display:flex;flex-direction:column;gap:8px;padding:8px 0}.sk i{display:block;height:32px;border-radius:8px;background:rgba(255,255,255,.05)}.sk i:nth-child(3n){width:72%}.sk i:nth-child(3n+1){width:88%}
.tt-pager{display:flex;align-items:center;gap:8px;padding:8px 4px;color:var(--dim);font-size:12.5px;flex-wrap:wrap}
.tt-reader{position:absolute;top:8px;right:8px;bottom:8px;width:min(580px,calc(100% - 16px));z-index:5;background:#0e1016;border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.5);display:flex;flex-direction:column;min-width:0;overflow:hidden}
.tt-reader[hidden]{display:none}
.tt-reader header{padding:16px;border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:8px;position:relative;min-width:0}
.tt-reader h2{margin:0;font-size:16px;font-weight:600;padding-right:48px;overflow-wrap:anywhere}.tt-reader .meta{color:var(--dim);font-size:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;overflow-wrap:anywhere;min-width:0}
.tt-reader .x{position:absolute;top:12px;right:12px;width:32px;height:32px;border:1px solid var(--line);border-radius:8px;background:none;font-size:18px;line-height:1}
.tt-reader .x:hover{border-color:rgba(255,255,255,.3)}
.tt-reader .chunks{display:flex;align-items:center;gap:8px;color:var(--dim);font-size:12px}.tt-reader .chunks .tt-btn{padding:0 12px}
.tt-reader .scroll{flex:1 1 auto;min-height:0;overflow:auto;display:flex;flex-direction:column}
.tt-reader pre{flex:1 1 auto;margin:0;padding:16px 16px 24px;white-space:pre-wrap;overflow-wrap:anywhere;font:12.5px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;color:#d6d3c9}
@container (max-width:900px){.tt-asof{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;min-height:72px}} /* 72 = three lines */
@container (max-width:760px){.tt-main.has-q{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,2fr) minmax(0,3fr)}.tt-day{width:auto;flex:1 1 96px;font-size:16px}.tt-legend{display:none}.tt-tools{justify-content:flex-end}.chip{width:auto}.row .proj{display:none}}
@media (prefers-reduced-motion:no-preference){.tt-btn,.row{transition:background .12s,border-color .12s}.sk i{animation:ttpulse 1.2s ease-in-out infinite}}
@keyframes ttpulse{0%,100%{opacity:.5}50%{opacity:1}}
@media (max-width:480px){.tt-search kbd{display:none}}`;
