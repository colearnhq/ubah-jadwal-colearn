
export default async function handler(req, res) {
  const APPS_SCRIPT_URL =
    'https://script.google.com/macros/s/AKfycbzkjL5zqCQPUotl_vXVupZRGy3RIIScoGa9evcy7Qdl2srmArGeWFqYD3jseOsHKCSqlQ/exec';

  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({
      error: 'Method not allowed'
    });
  }

  const HARI = {
    Senin: 1,
    Selasa: 2,
    Rabu: 3,
    Kamis: 4,
    Jumat: 5,
    Sabtu: 6,
    Minggu: 7
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const upstream = await fetch(APPS_SCRIPT_URL, {
      redirect: 'follow',
      signal: controller.signal
    });

    if (!upstream.ok) {
      throw new Error('Sumber jadwal tidak dapat diakses');
    }

    const parsed = await upstream.json();

    const semua = Array.isArray(parsed)
      ? parsed
      : parsed.jadwal || parsed.data;

    if (!Array.isArray(semua)) {
      throw new Error('Format data jadwal tidak valid');
    }

    const jadwal = semua.filter(s => {
      if (!s.slot_name || !String(s.slot_name).trim()) {
        return false;
      }

      if (String(s.status).trim() !== 'Available') {
        return false;
      }

      return Number(s.sisa_kursi) > 0;
    });

    jadwal.sort((a, b) => {
      const hariA =
        HARI[String(a.days).split(',')[0].trim()] || 99;

      const hariB =
        HARI[String(b.days).split(',')[0].trim()] || 99;

      if (hariA !== hariB) {
        return hariA - hariB;
      }

      return String(a.session_time).localeCompare(
        String(b.session_time),
        undefined,
        { numeric: true }
      );
    });

    const result = jadwal.map(s => ({
      course_grade: s.course_grade,
      subject: s.subject,
      frequency: s.frequency,
      slot_name: s.slot_name,
      days: s.days,
      session_time: s.session_time,
      teacher_name: s.teacher_name,
      status: s.status,
      first_class_on_that_slot:
        s.first_class_on_that_slot || ''
    }));

    return res.status(200).json(result);

  } catch (error) {
    return res.status(
      error.name === 'AbortError' ? 504 : 502
    ).json({
      error: 'Jadwal belum dapat dimuat. Silakan coba lagi.'
    });

  } finally {
    clearTimeout(timeout);
  }
}

