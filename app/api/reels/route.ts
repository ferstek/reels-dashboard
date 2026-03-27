export async function POST(req: Request) {
  try {
    const body = await req.json();
    const handles = Array.isArray(body.handles) ? body.handles : [];

    if (!handles.length) {
      return Response.json(
        { error: 'Tenés que enviar al menos una cuenta.' },
        { status: 400 }
      );
    }

    const token = process.env.APIFY_TOKEN;

    if (!token) {
      return Response.json(
        { error: 'Falta APIFY_TOKEN en .env.local' },
        { status: 500 }
      );
    }

    const cleanHandles = handles
      .map((h: string) => h.trim())
      .filter(Boolean)
      .map((h: string) => h.replace(/^@/, ''));

    // Actor específico de reels
    const actorId = 'apify~instagram-reel-scraper';

    // OJO: acá definís cuántos reels querés por perfil
    const actorInput = {
      username: cleanHandles,
      resultsLimit: 30,
    };

    const response = await fetch(
      `https://api.apify.com/v2/acts/${actorId}/run-sync-get-dataset-items?token=${token}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(actorInput),
        cache: 'no-store',
      }
    );

    if (!response.ok) {
      const text = await response.text();
      return Response.json(
        { error: 'Error en Apify', detail: text },
        { status: 500 }
      );
    }

    const data = await response.json();

    return Response.json({ items: data });
  } catch (error: any) {
    return Response.json(
      { error: 'Error interno', detail: error?.message || 'Error desconocido' },
      { status: 500 }
    );
  }
}