/** Placeholder streaming chat route handler until the chat backend is implemented. */
export function POST(): Response {
  return Response.json(
    { error: 'Not implemented' },
    { status: 501, headers: { 'Cache-Control': 'private, no-store' } },
  );
}
