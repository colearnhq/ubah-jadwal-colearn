
export const config = {
  api: {
    bodyParser: false
  }
};

const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL;
const API_KEY =
  process.env.VERCEL_ENV === 'production'
    ? process.env.PRODUCTION_API_KEY
    : process.env.STAGING_API_KEY;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({
      success: false,
      error: 'Method not allowed'
    });
  }

  if (!APPS_SCRIPT_URL || !API_KEY) {
    return res.status(500).json({
      success: false,
      error: 'Konfigurasi staging belum lengkap.'
    });
  }

  let payload;

  try {
    const chunks = [];
    let size = 0;

    for await (const chunk of req) {
      const buffer = Buffer.isBuffer(chunk)
        ? chunk
        : Buffer.from(chunk);

      size += buffer.length;

      if (size > 32768) {
        return res.status(413).json({
          success: false,
          error: 'Data pengajuan terlalu besar.'
        });
      }

      chunks.push(buffer);
    }

    payload = JSON.parse(
      Buffer.concat(chunks).toString('utf8')
    );

    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      !['submit', 'validate'].includes(payload.action) ||
      typeof payload.user_id !== 'string' ||
      !payload.user_id.trim() ||
      !payload.jadwalBaru ||
      typeof payload.jadwalBaru !== 'object' ||
      Array.isArray(payload.jadwalBaru) ||
      !Object.keys(payload.jadwalBaru).length
    ) {
      return res.status(400).json({
        success: false,
        error: 'Data pengajuan belum lengkap.'
      });
    }

    if (
      payload.action === 'submit' &&
      (
        typeof payload.submission_key !== 'string' ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(payload.submission_key) ||
        typeof payload.alasan !== 'string' ||
        !payload.alasan.trim()
      )
    ) {
      return res.status(400).json({
        success: false,
        error: 'Data pengajuan belum lengkap.'
      });
    }

  } catch (error) {
    return res.status(400).json({
      success: false,
      error: 'Data pengajuan tidak valid.'
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const response = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify({
        action: payload.action,
        user_id: payload.user_id,
        submission_key: payload.submission_key,
        alasan: payload.alasan,
        jadwalBaru: payload.jadwalBaru,
        missed_class_confirmation:
          payload.missed_class_confirmation || {},
        api_key: API_KEY
      }),
      redirect: 'follow',
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error('Backend tidak dapat diakses');
    }

    const data = await response.json();

    if (data.success !== true) {
      return res.status(422).json({
        success: false,
        error: data.error || 'Pengajuan belum berhasil diproses.'
      });
    }

    if (payload.action === 'validate') {
      if (!Array.isArray(data.items)) {
        throw new Error('Respons validasi tidak valid');
      }

      return res.status(200).json({
        success: true,
        items: data.items
      });
    }

    if (
      typeof data.request_id !== 'string' ||
      !data.request_id
    ) {
      throw new Error('Respons pengajuan tidak valid');
    }

    return res.status(200).json(data);

  } catch (error) {
    const isTimeout = error.name === 'AbortError';

    return res.status(isTimeout ? 504 : 502).json({
      success: false,
      error: payload.action === 'validate'
        ? 'Jadwal belum dapat divalidasi. Silakan coba lagi.'
        : 'Penyimpanan belum dapat dikonfirmasi. Silakan perbarui riwayat sebelum mencoba lagi.'
    });

  } finally {
    clearTimeout(timeout);
  }
}
