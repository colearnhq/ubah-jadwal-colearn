
const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL;
const API_KEY =
  process.env.VERCEL_ENV === 'production'
    ? process.env.PRODUCTION_API_KEY
    : process.env.STAGING_API_KEY;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({
      status: 'error',
      error: 'Method not allowed'
    });
  }

  if (!APPS_SCRIPT_URL || !API_KEY) {
    return res.status(500).json({
      status: 'error',
      error: 'Konfigurasi staging belum lengkap'
    });
  }

  const hp = req.query.hp;

  if (typeof hp !== 'string' || !/^\d{7,15}$/.test(hp)) {
    return res.status(400).json({
      status: 'error',
      error: 'Format nomor HP tidak valid'
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        action: 'lookup',
        api_key: API_KEY,
        hp: hp
      }),
      redirect: 'follow',
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error('Backend lookup tidak dapat diakses');
    }

    const data = await response.json();

    if (data.status === 'error' || data.success === false) {
      return res.status(502).json({
        status: 'error',
        error: 'Gagal membaca data murid'
      });
    }

    if (!['found', 'not_found', 'multiple_found'].includes(data.status)) {
      throw new Error('Respons lookup tidak valid');
    }

    if (
      data.status === 'found' &&
      (!data.data || !data.data.user_id)
    ) {
      throw new Error('Data user_id belum tersedia');
    }

    if (
      data.status === 'multiple_found' &&
      (
        !Array.isArray(data.students) ||
        data.students.length < 2 ||
        data.students.some(student => !student || !student.user_id)
      )
    ) {
      throw new Error('Daftar murid tidak valid');
    }

    return res.status(200).json(data);

  } catch (error) {
    return res.status(
      error.name === 'AbortError' ? 504 : 502
    ).json({
      status: 'error',
      error: error.name === 'AbortError'
        ? 'Pencarian terlalu lama. Silakan coba lagi.'
        : 'Gagal membaca data murid. Silakan coba lagi.'
    });

  } finally {
    clearTimeout(timeout);
  }
}
