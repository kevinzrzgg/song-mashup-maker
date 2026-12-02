// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>;
// the platform ships no stylesheet of its own, so the site's look is this
// recipe and the styles its engineer writes. Rules that fetch, execute or
// cover the page are not allowed in it.
export const recipeStyles: string = ":root{--background:#102033;--surface:#1a3148;--text:#f3efe6;--accent:#e2a322;--secondary:#8eb4c9;--on-accent:#1a1408;--line:#3c5c78;--space-related:8px;--space-group:16px;--space-section:48px}html,body{margin:0;background:var(--background);color:var(--text);font-family:Figtree,Segoe UI,sans-serif;font-size:18px;line-height:1.55}h1,h2,h3{font-family:Fraunces,Georgia,serif;font-weight:560;text-wrap:balance}p,li{text-wrap:pretty}.wrap{max-width:1200px;margin-inline:auto;padding-inline:clamp(16px,4vw,32px)}a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid var(--accent);outline-offset:2px}@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}";
