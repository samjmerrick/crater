// A stand-in for PocketBase with crater_saves and the cookie sign-in, for when the real one isn't at hand. It keeps to what
// the page can notice: the addresses, the status codes and the collection's owner-only rules.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

export async function stub(password) {
  const people = new Map(), signIns = new Map(), records = [];
  const newId = () => randomUUID().replaceAll("-", "").slice(0, 15);
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    const url = new URL(req.url, "http://x");
    const send = (status, json, headers = {}) => res.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(json));
    const token = /games_session=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
    // An Authorization header wins over the cookie, as with the real one.
    const me = req.headers.authorization ? null : people.get(signIns.get(token));

    if (url.pathname === "/auth/me") return me ? send(200, { ...me, role: "member", demo: false, label: "" }) : send(401, {});
    if (url.pathname === "/auth/sign-in" && req.method === "GET") {
      return res.writeHead(200, { "content-type": "text/html" }).end(`<form method="post"><input type="hidden" name="next" value="${encodeURI(url.searchParams.get("next"))}">
        <label>Email <input name="email"></label><label>Password <input name="password" type="password"></label><button>Sign in</button></form>`);
    }
    if (url.pathname === "/auth/sign-in") {
      const form = new URLSearchParams(body);
      if (!people.has(form.get("email")) || form.get("password") !== password) return send(401, {});
      const fresh = newId();
      signIns.set(fresh, form.get("email"));
      return send(303, {}, { location: form.get("next"), "set-cookie": `games_session=${fresh}; Path=/; Max-Age=7776000; HttpOnly; SameSite=Lax` });
    }
    if (url.pathname === "/auth/sign-out") {
      // Clears the cookie in this browser only, as the real one does.
      return send(200, {}, { "set-cookie": "games_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax" });
    }

    const [, id] = /^\/api\/collections\/crater_saves\/records(?:\/(\w+))?$/.exec(url.pathname) ?? [];
    if (!url.pathname.startsWith("/api/collections/crater_saves/records")) return send(404, {});
    if (!me) return send(401, {});
    const mine = records.filter((r) => r.user === me.id);
    if (req.method === "GET") {
      const wanted = /^user\s*=\s*["'](\w+)["']$/.exec(url.searchParams.get("filter") ?? "")?.[1];
      const items = mine.filter((r) => !wanted || r.user === wanted);
      return send(200, { page: 1, perPage: 1000, totalItems: items.length, totalPages: 1, items });
    }
    const json = JSON.parse(body);
    if (req.method === "POST") {
      if (json.user !== me.id || mine.length) return send(400, {});
      records.push({ id: newId(), ...json });
      return send(200, records.at(-1));
    }
    const record = mine.find((r) => r.id === id);
    if (!record || (json.user ?? me.id) !== me.id) return send(404, {});
    return send(200, Object.assign(record, json));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return {
    port: server.address().port,
    async add(email) { people.set(email, { id: newId(), email, name: "" }); },
    endSignIns(email) { for (const [token, who] of signIns) if (who === email) signIns.delete(token); },
    async close() { server.closeAllConnections(); server.close(); },
  };
}
