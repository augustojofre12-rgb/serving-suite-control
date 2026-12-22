// Lee la foto de una tarjeta de fichado. La clave queda en Vercel (ANTHROPIC_API_KEY).
const SUPABASE_URL = 'https://jwxvinzhzxovrzmbttre.supabase.co'
const SUPABASE_KEY = 'sb_publishable_HvpGskr7s5sW7QdU6cEOrA_BLouqb_S'

const ESQUEMA = {
  type: 'object',
  properties: {
    nombre: { type: 'string' },
    dias: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          dia: { type: 'integer' },
          marcas: { type: 'array', items: { type: 'string' } },
          dudoso: { type: 'boolean' }
        },
        required: ['dia', 'marcas', 'dudoso'],
        additionalProperties: false
      }
    }
  },
  required: ['nombre', 'dias'],
  additionalProperties: false
}

async function esCoordinador(token) {
  const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` }
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers })
  if (!r.ok) return false
  const { id } = await r.json()
  const u = await fetch(`${SUPABASE_URL}/rest/v1/usuarios?id=eq.${id}&select=rol`, { headers })
  if (!u.ok) return false
  return (await u.json())[0]?.rol === 'coordinador'
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' })
  const token = (req.headers.authorization || '').replace('Bearer ', '')
  if (!token || !(await esCoordinador(token))) return res.status(403).json({ error: 'No autorizado' })
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ error: 'Falta cargar ANTHROPIC_API_KEY en Vercel' })

  const { imagen, desde, hasta } = req.body || {}
  if (!imagen) return res.status(400).json({ error: 'Falta la foto' })

  const instruccion = `Es la foto de una tarjeta de fichado de un empleado. Corresponde a la quincena del ${desde} al ${hasta}.
Para cada día que tenga horarios, devolvé el número de día del mes y todas las marcas en orden cronológico, en formato HH:MM de 24 horas.
No redondees ni inventes horarios. Si una marca no se lee bien, o no es claro a qué día corresponde, poné dudoso en true.
En nombre poné el nombre que figure en la tarjeta, o una cadena vacía si no hay.`

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      model: 'claude-sonnet-5-5',
      max_tokens: 16000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMA } },
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imagen } },
          { type: 'text', text: instruccion }
        ]
      }]
    })
  })

  const data = await r.json()
  if (!r.ok) return res.status(502).json({ error: data.error?.message || 'Error al leer la tarjeta' })
  if (data.stop_reason !== 'end_turn') return res.status(502).json({ error: 'No se pudo leer la tarjeta, probá con otra foto' })
  const texto = data.content.find(c => c.type === 'text')?.text
  return res.status(200).json(JSON.parse(texto))
}
