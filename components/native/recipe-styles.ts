// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>.
// The page's geometry is the platform's layout kit (app/frame.css); the site's
// look is this recipe and the styles its engineer writes. Rules that fetch,
// execute or cover the page are not allowed in it.
export const recipeStyles: string = ":root{--background:#141009;--surface:#221a10;--surface-alt:#2c2216;--text:#f3ead9;--text-quiet:#c7b99e;--accent:#eda12f;--accent-deep:#c07f14;--on-accent:#201505;--secondary:#9db4a8;--danger:#e07a5f;--line:rgba(243,234,217,.30);--radius:10px;--radius-card:16px;}body{font-family:'Public Sans','Segoe UI',Arial,sans-serif;line-height:1.6;}h1,h2,h3{font-family:'Archivo','Helvetica Neue',Arial,sans-serif;font-weight:700;letter-spacing:-0.01em;text-wrap:balance;}";
