// Regalo (1/3) — arma la petición a OpenAI con los mismos prompts del flujo original.
const p = $('Procesar').first().json;
const n = p.negocio;
const SYSTEM = `Eres un experto en marketing digital y diseño de contenido.
Tu tarea es generar el contenido para una guía de lead magnet de una sola página.
Responde ÚNICAMENTE en JSON válido, sin texto adicional, sin backticks, sin explicaciones.

REGLA CRÍTICA: El campo unsplashId debe ser un ID real y válido de una foto de Unsplash relacionada al rubro del negocio. Ejemplos reales:
- Belleza/spa: 1560066984-138dadb4c035
- Restaurante/comida: 1565299624-958547702185
- Fitness/gym: 1534438327-1c35a87d3d19
- Tecnología: 1518770660439-4636190af475
- Moda: 1445205170230-053b83016050`;
const USER = `Genera el contenido completo para una guía de lead magnet de una sola página basada en la siguiente información del negocio:

- Empresa: ${n.nombre_empresa}
- Sector: ${n.sector}
- Producto/Servicio: ${n.producto}
- Cliente ideal: ${n.publico}
- Problema que resuelve: ${n.problema}
- Resultado que obtiene el cliente: ${n.resultado}
- Diferenciador: ${n.diferenciador}
- Tono de comunicación: ${n.tono}
- Instagram: ${n.instagram}

Devuelve exactamente este JSON:
{
  "unsplashId": "ID real de foto Unsplash relacionada al rubro del negocio",
  "titulo": "primera parte del título, máximo 5 palabras",
  "tituloAccento": "parte del título en color de marca, máximo 4 palabras",
  "subtitulo": "descripción breve del contenido de la guía, máximo 15 palabras",
  "tema": "palabra clave del lead magnet en mayúsculas",
  "icono1": "un solo emoji relevante al tip 1",
  "tip1Titulo": "título del tip 1, máximo 6 palabras",
  "tip1Contenido": "contenido del tip 1, máximo 2 líneas",
  "icono2": "un solo emoji relevante al tip 2",
  "tip2Titulo": "título del tip 2, máximo 6 palabras",
  "tip2Contenido": "contenido del tip 2, máximo 2 líneas",
  "icono3": "un solo emoji relevante al tip 3",
  "tip3Titulo": "título del tip 3, máximo 6 palabras",
  "tip3Contenido": "contenido del tip 3, máximo 2 líneas",
  "ctaTitulo": "título llamativo del CTA, máximo 6 palabras",
  "ctaSubtitulo": "subtítulo del CTA, máximo 8 palabras",
  "ctaBoton": "texto del botón, máximo 4 palabras",
  "palabra_clave": "una sola palabra en mayúsculas que active el DM de Instagram",
  "mensaje_bienvenida": "empieza con Hola {{contact.name}}!, máximo 2 líneas, termina con pregunta de sí/no",
  "contenido_regalo": "tip o mini guía relacionada al tema, máximo 4 líneas con emojis"
}`;
return [{ json: { body: {
  model: 'gpt-4.1-mini',
  response_format: { type: 'json_object' },
  temperature: 0.7,
  messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: USER }],
} } }];
