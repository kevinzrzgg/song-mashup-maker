// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>.
// The page's geometry is the platform's layout kit (app/frame.css); the site's
// look is this recipe and the styles its engineer writes. Rules that fetch,
// execute or cover the page are not allowed in it.
export const recipeStyles: string = ":root{--background:#16130f;--surface:#241e18;--text:#f3eadf;--accent:#e07a2f;--secondary:#cbbba6;--on-accent:#1a120c;--line:#3a3128;--radius:14px}html,body{background:var(--background);color:var(--text)}";
