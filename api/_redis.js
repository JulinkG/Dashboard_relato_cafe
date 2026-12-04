// Cliente mínimo de Upstash Redis por REST (la base que Vercel conecta desde Storage).
// Vercel inyecta KV_REST_API_URL/KV_REST_API_TOKEN o UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN.

function conexion() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    const e = new Error("Falta conectar la base de datos: en Vercel ve a Storage → Upstash Redis y conéctala a este proyecto.");
    e.code = "config";
    throw e;
  }
  return { url: url.replace(/\/$/, ""), token };
}

// Ejecuta varios comandos en una sola petición. Devuelve los resultados en orden.
export async function redis(...comandos) {
  const { url, token } = conexion();
  const r = await fetch(`${url}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(comandos),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok || !Array.isArray(d)) {
    const e = new Error(`La base de datos respondió ${r.status}.`);
    e.code = "redis";
    throw e;
  }
  return d.map((x) => {
    if (x && x.error) {
      const e = new Error(`Error de la base de datos: ${x.error}`);
      e.code = "redis";
      throw e;
    }
    return x ? x.result : null;
  });
}

export const json = (s) => {
  if (s == null) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};
