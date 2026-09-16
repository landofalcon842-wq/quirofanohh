// netlify/functions/login.js
// QuirófanoHH — Validación de credenciales en el servidor
// Hospital Humanitario · Fundación Pablo Jaramillo Crespo
//
// Por qué existe: antes el navegador descargaba la tabla users completa
// —incluidas las contraseñas— y comparaba localmente. Cualquiera podía
// reproducir esa petición con la clave pública que figura en el código.
// Ahora las contraseñas viven en user_secrets, una tabla sin políticas de
// acceso: solo alcanzable con la clave de servicio, que nunca sale de aquí.

const SUPA_URL     = process.env.SUPABASE_URL;
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY;

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const responder = (statusCode, obj) => ({
  statusCode, headers: JSON_HEADERS, body: JSON.stringify(obj)
});

// Consulta con la clave de servicio — omite las políticas de seguridad
async function supa(path) {
  const res = await fetch(`${SUPA_URL}/rest/v1/${path}`, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  return res.json();
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return responder(405, { ok: false, error: 'Método no permitido' });
  }

  if (!SUPA_URL || !SERVICE_KEY) {
    return responder(500, {
      ok: false,
      error: 'Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en las variables de Netlify.'
    });
  }

  let body;
  try { body = JSON.parse(event.body); }
  catch { return responder(400, { ok: false, error: 'Petición mal formada' }); }

  const usuario = String(body.usuario || '').trim().toLowerCase();
  const clave   = String(body.clave || '');
  const rol     = String(body.rol || '').trim();

  if (!usuario || !clave) {
    return responder(400, { ok: false, error: 'Usuario y contraseña son obligatorios' });
  }

  try {
    // 1 · Buscar al usuario. Se piden solo los campos necesarios: la
    //     contraseña no está en esta tabla ni se devuelve nunca.
    const campos = 'id,username,name,role,email,phone,esp,turno,on_duty';
    const filas = await supa(
      `users?username=eq.${encodeURIComponent(usuario)}&select=${campos}`
    );

    // Mensaje idéntico para usuario inexistente y clave incorrecta:
    // evita revelar qué usuarios existen en el sistema.
    const generico = { ok: false, error: 'Usuario o contraseña incorrectos' };
    if (!filas.length) return responder(401, generico);

    const u = filas[0];

    // 2 · Verificar el rol seleccionado en la pantalla de ingreso
    if (rol && u.role !== rol) {
      return responder(401, { ok: false, error: 'El rol seleccionado no corresponde a este usuario' });
    }

    // 3 · Contrastar la contraseña contra la tabla protegida
    const secretos = await supa(
      `user_secrets?user_id=eq.${encodeURIComponent(u.id)}&select=pass`
    );
    if (!secretos.length) return responder(401, generico);
    if (secretos[0].pass !== clave) return responder(401, generico);

    // 4 · Devolver únicamente los datos del usuario autenticado
    return responder(200, {
      ok: true,
      user: {
        id: u.id, user: u.username, name: u.name, role: u.role,
        email: u.email || '', phone: u.phone || '',
        esp: u.esp || '', turno: u.turno || '', on_duty: u.on_duty || false
      }
    });

  } catch (e) {
    console.error('[login]', e.message);
    return responder(500, { ok: false, error: 'Error del servidor al validar las credenciales' });
  }
};
