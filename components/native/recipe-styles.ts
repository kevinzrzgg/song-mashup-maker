// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>.
// The page's geometry is the platform's layout kit (app/frame.css); the site's
// look is this recipe and the styles its engineer writes. Rules that fetch,
// execute or cover the page are not allowed in it.
export const recipeStyles: string = ":root{--background:#16110b;--surface:#241a10;--surface-alt:#2e2216;--text:#f1e8db;--text-quiet:#b8a893;--accent:#eda12f;--on-accent:#241a10;--secondary:#9db4a8;--line:#3a2c1c;--radius:18px;--radius-s:10px}body{background:var(--background);color:var(--text);font-family:'Onest','Segoe UI',sans-serif}h1,h2,h3{font-family:'Big Shoulders Display','Arial Narrow',sans-serif;font-weight:700;letter-spacing:.01em}";
