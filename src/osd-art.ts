namespace RetroCrt {
  // The mascot caption and station initials use hand-drawn paths.
  // Only the mascot fly-by animates; the resting pose has one coin.
  export const tripleWiggleMark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 209" fill="#ffe017" stroke="#170f1b" stroke-width="6.8" stroke-linejoin="round" stroke-linecap="round">
  <g class="lp-body">
    <!-- Crouched forepaw and a compact, turning body. -->
    <path d="M55 75Q71 53 123 52Q179 52 184 103Q176 141 116 145Q73 143 43 120L26 129Q9 133 8 116Q5 103 19 96L42 89Z"/>
    <path d="M18 117Q18 109 25 108M29 123Q28 115 35 114" fill="none" stroke-width="4"/>
    <path d="M39 106Q71 123 87 99L116 124L89 134Q48 124 39 106Z" stroke="none" fill="#ff9629"/>
    <path d="M109 117C93 121 82 144 94 158C106 173 129 156 135 136" fill="#ffb31c"/>
    <path d="M95 143l2 4m7-6 2 5" fill="none" stroke-width="5"/>
    <g class="lp-look">
      <g transform="rotate(-10 65 65)">
        <path d="M23 49C-3 27 22 0 47 22Q71 11 93 25C118 1 143 37 114 54C131 101 85 117 46 107Q8 101 17 66Z"/>
        <path d="M27 37C17 29 25 19 35 28ZM101 34C113 23 121 35 109 43Z" fill="#ff7390" stroke-width="4"/>
        <path d="M29 57Q35 24 80 24Q44 31 29 57Z" fill="#fff8a0" stroke="none"/>
        <path d="M43 41l-5 4m24-16-3 5m16-6 1 2M105 56l2 5M25 75l2 3" fill="none" stroke-width="8"/>
        <path d="M30 89Q34 73 54 77Q78 57 102 78Q106 100 74 106Q42 108 30 89" fill="#fff2b3" stroke="none"/>
        <path d="m31 58 12 5-12 4" fill="none" stroke-width="6"/>
        <path d="M65 54Q79 59 95 51Q93 73 79 72Q66 71 65 54Z" fill="#fff" stroke-width="4"/>
        <path d="M84 57v8" stroke-width="9"/>
        <circle cx="82" cy="58" r="1.6" fill="#fff" stroke="none"/>
        <path d="M70 45q10-1 15-6" stroke-width="5"/>
        <path d="M46 73Q44 66 57 68Q65 69 56 76Q51 81 46 73Z" fill="#170f1b" stroke-width="2"/>
        <path d="M45 84Q51 86 54 79Q63 88 77 76Q73 99 61 99Q53 98 52 84" fill="#170f1b" stroke-width="4.2"/>
        <path d="M57 92Q64 85 73 88Q68 101 60 96Z" fill="#ff617c" stroke="none"/>
        <path d="m33 76 6 2m47 2 7-3" stroke="#ff795e" stroke-width="5"/>
      </g>
    </g>
    <g class="lp-wiggle">
      <g class="lp-kick">
        <path d="M170 116Q184 90 201 114L217 136Q235 123 245 139Q256 157 225 168Q206 177 193 154Z"/>
        <g transform="rotate(-25 228 151)" stroke="none" fill="#241223">
          <ellipse cx="225" cy="155" rx="10" ry="7"/><circle cx="216" cy="145" r="3.7"/><circle cx="226" cy="141" r="4"/><circle cx="237" cy="144" r="3.8"/>
        </g>
      </g>
      <!-- Tail and the two round haunches turn as a single unit. -->
      <path d="M95 97C98 76 133 62 147 80C159 50 199 56 210 86C226 130 179 157 154 137C124 160 76 139 90 101Z" stroke="none"/>
      <path d="M91 107Q109 145 153 123Q188 139 211 100C216 133 178 155 154 137C124 159 85 139 91 107" fill="#ffa122" stroke="none"/>
      <path d="M146 79C160 52 200 56 210 86C227 130 179 157 154 137C124 159 78 139 90 101Q100 71 134 74" fill="none"/>
      <path d="M154 137Q142 129 146 111" fill="none" stroke-width="6"/>
      <path d="M109 91q8-7 18-6m47-14q11-1 17 6" stroke="#fff59b" stroke-width="7" fill="none"/>
      <path d="M100 111l1 5m9 8 4 1m84-34 2 5m-6 11-3 2" stroke-width="8.5"/>
      <path transform="translate(9)" d="M122 108l5 1m45-6 5-2" stroke="#ff8465" stroke-width="7"/>
      <g class="lp-tail">
        <path d="M145 87C149 62 149 51 139 40C128 25 138 12 151 12C167 11 170 25 163 31" fill="none" stroke-width="22"/>
        <path d="M145 87C149 62 149 51 139 40C128 25 138 12 151 12C167 11 170 25 163 31" fill="none" stroke="#ffe017" stroke-width="10"/>
        <path d="M139 43l10-6m-7 26 11-1" fill="none" stroke-width="8"/>
        <path d="M161 17q9 8 2 14" fill="none" stroke-width="14"/>
      </g>
    </g>
    <g fill="none" stroke-width="5">
      <path d="m12 69-6-6m9 20-9 1"/>
      <path class="lp-snap" d="M222 76q8 10 8 24m6-32q9 11 10 25" stroke="#ffe017" style="filter:drop-shadow(1px 1px 1px #100814)"/>
    </g>
    <g class="lp-prize">
      <g class="lp-coin">
        <circle cx="207" cy="31" r="24" fill="#ffad19"/>
        <circle cx="205" cy="29" r="19" fill="#ffe228" stroke-width="2.6"/>
        <path d="M191 25q1-6 8-9" stroke="#fffbc0" stroke-width="3"/>
        <path d="m205 21 8 8-8 8-8-8Z" stroke-width="4" fill="#fffbdc"/>
      </g>
      <path class="lp-like" opacity="0" d="M183 26H194L204 9Q208 3 214 9Q217 15 212 23H225Q233 23 229 36L223 49Q221 53 215 53H183ZM194 26V52" fill="#68dff8" stroke-width="6"/>
      <path class="lp-star" opacity="0" d="M206 5 215 20 234 23 220 36 223 54 205 46 188 54 190 36 178 23 197 20Z" fill="#ff7892" stroke-width="6"/>
      <path d="M237 15l6-6m-4 20 9-1" stroke-width="5" stroke="#ffe017" style="filter:drop-shadow(1px 1px 1px #100814)"/>
    </g>
  </g>
  <!-- Custom block lettering. The line break under the haunches stays fixed. -->
  <g transform="translate(16 166) rotate(-4) skewX(-14)" stroke-linejoin="round">
    <path d="M0 7H34L36-6H78L82-3H122L126-7H174L177 34L136 37L125 34L81 37L77 35L34 38V24H-2Z" fill="#170f1b" stroke-width="6"/>
    <g fill="none" stroke-width="5" stroke-linecap="square">
      <path d="M5 15H29M88 3H115M91 16H112M86 29H117" stroke="#ffdc19" stroke-width="6.6"/>
      <path transform="translate(2)" d="M39 30Q41 23 41 11V1H50V30H47M41 11H50M41 20H50M65 0v3M56 9V4H74V9M58 13H72M65 13V28M65 21H72M57 19 55 30M57 24Q60 30 74 30" stroke="#fff8ce" stroke-width="4"/>
      <path transform="translate(9)" d="M122 1l4 5M120 13H126V26L120 30M126 26Q132 32 159 30M133 5H158M143 0 135 14H158M148 10V26M132 21H159" stroke="#ffdc19" stroke-width="4.2"/>
    </g>
  </g>
</svg>`;

  export const stationMark = (
    channel: string,
  ) => `<svg viewBox="0 0 164 73" xmlns="http://www.w3.org/2000/svg" fill="white">
  <!-- RCRT channel mark. Keep the original two scanlines. -->
  <g fill="none" stroke-linejoin="round" stroke-linecap="round">
    <rect x="5" y="7" width="49" height="39" rx="11" stroke="white" stroke-width="6"/>
    <path d="M17 21H42M17 32H42" stroke="#47def9" stroke-width="6"/>
    <path d="M19 53H40" stroke="white" stroke-width="4"/>
  </g>
  <g transform="translate(66 6) skewX(-6) scale(.75 1)" fill="none" stroke="white" stroke-width="8" stroke-linejoin="round">
    <path d="M3 39V3H19Q29 3 29 13Q29 23 19 23H4M16 23L30 39M63 4H49Q40 4 40 13V28Q40 37 49 37H63M71 39V3H87Q97 3 97 13Q97 23 87 23H72M84 23L98 39M101 4H129M115 4V39"/>
  </g>
  <path d="M4 61H30V68H4Z" fill="#39dcee"/>
  <path d="M30 61H56V68H30Z" fill="#ffce42"/>
  <path d="M56 61H82V68H56Z" fill="#ff697c"/>
  <text x="161" y="69" text-anchor="end" style="font:italic 900 22px Arial,sans-serif">CH ${channel}</text>
</svg>`;
  const codes = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
  const segments = [
    "3,0 17,0 19,2 17,4 3,4 1,2",
    "20,3 20,15 18,17 16,15 16,7",
    "20,19 20,31 16,27 16,19 18,17",
    "1,32 3,30 17,30 19,32 17,34 3,34",
    "0,19 2,17 4,19 4,27 0,31",
    "0,3 4,7 4,15 2,17 0,15",
    "2,17 4,15 16,15 18,17 16,19 4,19",
  ];
  export function digits(time: string): string {
    let body = '<path d="M49 8h5v5h-5zM49 21h5v5h-5z"/>';
    for (const i of [0, 1, 3, 4]) {
      body += '<g transform="translate(' + [0, 24, 0, 59, 83][i] + ')">';
      segments.forEach((points, j) => {
        if (codes[+time[i]] & (1 << j)) body += '<polygon points="' + points + '"/>';
      });
      body += "</g>";
    }
    return '<svg viewBox="0 0 103 34" fill="currentColor">' + body + "</svg>";
  }
}

namespace RetroCrt {
  export const osdStyles = `
    :host { all:initial; display:block; position:absolute; inset:0; z-index:2;
      contain:layout paint style; overflow:hidden; pointer-events:none!important;
      user-select:none; font-family:"PingFang SC","Microsoft YaHei",sans-serif }
    :host([hidden]),[hidden]{ display:none!important }
    * { box-sizing:border-box; pointer-events:none!important }
    svg{ display:block; width:100%; height:auto; overflow:visible }
    #screen { position:absolute; overflow:hidden; container-type:size; color:#8aff96 }
    #clock,#signal,#mark { position:absolute; filter:drop-shadow(.08cqh .19cqh .08cqh #041209ed) drop-shadow(0 0 .22cqh #07192388);
      mask-image:repeating-linear-gradient(#000 0 2px,#000d 2px 3px) }
    #clock,#signal { top:6.4%; right:4.5% }
    #clock { width:min(12cqw,19cqh); opacity:.86 }
    #clock.on-left { right:auto;left:4.5% }
    #clock.dim { opacity:.75 }
    #clock svg {stroke:#09240d;stroke-width:.65px;paint-order:stroke fill}
    #case { position:absolute; transform:translate(-50%,-50%); color:#ffac61;
      background:linear-gradient(#151412,#080909 45%,#120e09);
      padding:0; display:grid; place-items:center; aspect-ratio:2.68; border-radius:4px; box-shadow:inset 0 1px 3px black,0 1px 1px #fff3 }
    #case svg { width:77%; filter:drop-shadow(0 0 2px #ff781c55) }
    #motion { position:absolute; inset:0 }
    #mark { position:absolute; width:min(11.4cqw,17cqh); top:6.3%; left:4.5%; opacity:.75 }
    #mark.leopard { width:min(10.2cqw,14cqh) }
    #motion.right #mark { left:auto;right:4.5% }
    #motion.fly { animation:travel 6.2s linear both }
    #motion.fly #mark { left:0;top:0; opacity:1 }
    /* The scanline mask clips at the border box. Leave room for the kick without moving the SVG. */
    #motion.fly #mark.leopard {
      width:min(11.5cqw,17cqh); box-sizing:content-box; padding-right:min(2.3cqw,3.4cqh)
    }
    /* Two short triples at the ends. Between them only the travel moves. */
    .lp-like, .lp-star {opacity:0}
    #motion.fly .lp-body {transform-origin:50% 46%;animation:lp-beat 6.2s linear both}
    #motion.fly .lp-wiggle {transform-origin:48% 49%;animation:lp-swing 6.2s ease-out both}
    #motion.fly .lp-look {transform-origin:27% 42%;animation:lp-turn 6.2s ease-out both}
    #motion.fly .lp-kick {transform-origin:75% 60%;animation:lp-boot 6.2s ease-out both}
    #motion.fly .lp-tail {transform-origin:57% 41%;animation:lp-whip 6.2s ease-out both}
    #motion.fly .lp-prize {transform-origin:81% 14%;animation:lp-pop 6.2s ease-out both}
    #motion.fly .lp-like {animation:lp-like 6.2s step-end both}
    #motion.fly .lp-coin {animation:lp-coin 6.2s step-end both}
    #motion.fly .lp-star {animation:lp-star 6.2s step-end both}
    @keyframes lp-beat {
      0%,7%,12%,17%,22%,74%,79%,84%,89%,100% {transform:none}
      9%,14%,19%,76%,81%,86% {transform:translate(4%,2%) scale(1.05,.94)}
      10%,15%,20%,77%,82%,87% {transform:translate(4%,0) scale(.99,1.04)}
    }
    @keyframes lp-swing {
      0%,6%,23%,73%,90%,100% {transform:none}
      8%,18%,75%,85% {transform:translate(3%,-3%) rotate(-7deg)}
      10%,15%,20%,77%,82%,87% {transform:translate(-2%,2%) rotate(7deg)}
      13%,80% {transform:translate(-3%,-1%) rotate(-5deg)}
    }
    @keyframes lp-turn {
      0%,6%,11%,16%,22%,73%,78%,83%,89%,100% {transform:none}
      8%,18%,75%,85% {transform:rotate(-10deg)}
      13%,80% {transform:rotate(11deg)}
    }
    @keyframes lp-boot {
      0%,6%,11%,16%,22%,73%,78%,83%,89%,100% {transform:none}
      8%,18%,75%,85% {transform:rotate(-16deg)}
      13%,80% {transform:rotate(14deg)}
    }
    @keyframes lp-whip {
      0%,6%,11%,16%,21%,73%,78%,83%,88%,100% {transform:none}
      8%,18%,75%,85% {transform:rotate(13deg)}
      13%,80% {transform:rotate(1deg)}
    }
    @keyframes lp-pop {
      0%,6%,11%,16%,73%,78%,83% {transform:translate(-5%,7%) scale(.66)}
      7.6%,12.6%,17.6%,74.6%,79.6%,84.6% {transform:translate(1%,-1%) scale(1.02)}
      10.5%,15.5%,21%,72%,77.5%,82.5%,89%,100% {transform:none}
    }
    @keyframes lp-like {0%,11%,78%,100%{opacity:0}6%,73%{opacity:1}}
    @keyframes lp-coin {0%,11%,32%,78%,97%,100%{opacity:1}6%,16%,73%,83%{opacity:0}}
    @keyframes lp-star {0%,32%,97%,100%{opacity:0}16%,83%{opacity:1}}
    @keyframes travel {
      0% {transform:translate(85%,68%);opacity:0}
      8% {transform:translate(78%,63%);opacity:.86}
      42% {transform:translate(51%,42%);opacity:.23}
      56% {transform:translate(40%,33%);opacity:.23}
      91% {transform:translate(11%,11%);opacity:.82}
      100% {transform:translate(4%,6%);opacity:0}
    }
    #signal { display:flex; flex-direction:column; gap:1.3cqh; align-items:flex-end; opacity:.9 }
    #signal svg { width:auto; height:min(4.4cqh,3.4cqw) }
    #signal svg+svg { height:min(2.65cqh,1.95cqw) }
    #signal.transport, #signal.sound {background:#03191fd9; padding:.85cqh 1.35cqh}
    #signal.transport {color:#f3fff8; top:14%}
    #signal.transport svg:first-child { height:min(4.1cqh,3.1cqw) }
    #signal.sound { left:5%; right:auto; top:auto; bottom:31%;
      flex-direction:row; align-items:center; gap:2cqh }
    #signal.sound svg { height:min(3.4cqh,2.3cqw) }
    #signal i { width:min(1cqh,.72cqw);height:min(3cqh,2.1cqw);background:currentColor }
    #signal div {display:flex; gap:.4cqh }
    #signal i.empty {opacity:.22}
    #static {position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated}
    @media(prefers-reduced-motion:reduce){
      #motion.fly,#motion.fly * {animation:none!important}
      #motion.fly #mark {top:6.3%;left:4.5%;opacity:.68}
    }
  `;
}
