// Old address -> new platform.
// - Pages: a tiny page reads the player's ID and nickname from this origin's localStorage and passes
//   them in the URL hash, so returning players stay the same contributor (same split) on the new site.
// - /admin: plain permanent redirect.
// - /api/version: reports a new version, so game tabs that are still open reload themselves
//   (between games) and land on the redirect.
// - Other /api/*: forwarded to the same path on the new site (a cross-origin redirect would fail
//   CORS for an open tab's pending drawing uploads; forwarding keeps them same-origin).
interface Env { NEW_ORIGIN: string }

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const target = env.NEW_ORIGIN.replace(/\/$/, '') + url.pathname + url.search;

    if (url.pathname === '/api/version') {
      return Response.json({ version: 'moved' }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (url.pathname.startsWith('/api/')) {
      return fetch(new Request(target, request));
    }
    if (url.pathname.startsWith('/admin')) {
      return Response.redirect(target, 301);
    }

    const safe = (v: string) => JSON.stringify(v).replace(/</g, '\\u003c'); // no '</script>' break-out
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>ENSIA Digit Arcade has moved</title>
<script>
(function () {
  var t = ${safe(target)}, h = new URLSearchParams();
  try {
    var pid = localStorage.getItem('arcade_pid');
    if (pid) {
      h.set('pid', pid);
      var nick = localStorage.getItem('arcade_nick'); if (nick) h.set('nick', nick);
      if (localStorage.getItem('arcade_nick_set') === '1') h.set('nickset', '1');
    }
  } catch (e) {}
  location.replace(h.toString() ? t + '#' + h.toString() : t);
})();
</script></head><body style="font-family:sans-serif;text-align:center;padding:40px">
<p>The arcade has moved. <a href="${target.replace(/"/g, '%22').replace(/</g, '%3C')}">Continue to the new address</a>.</p></body></html>`;
    return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  },
};
