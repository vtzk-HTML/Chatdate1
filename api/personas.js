import { PUBLIC_PERSONAS } from "../lib/personas.js";

export function GET() {
  return new Response(JSON.stringify(PUBLIC_PERSONAS), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
