const crypto = require('crypto');

let ensureTablePromise = null;

function ensureChapterReadsTable(pool) {
  if (!ensureTablePromise) {
    ensureTablePromise = pool
      .query(`
        CREATE TABLE IF NOT EXISTS story_chapter_reads (
          id SERIAL PRIMARY KEY,
          story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
          chapter_number INTEGER NOT NULL,
          reader_key VARCHAR(160) NOT NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (story_id, chapter_number, reader_key)
        );
        CREATE INDEX IF NOT EXISTS idx_story_chapter_reads_story ON story_chapter_reads(story_id);
      `)
      .then(() =>
        pool.query('ALTER TABLE stories ADD COLUMN IF NOT EXISTS reads_count INTEGER DEFAULT 0;')
      )
      .then(() =>
        pool.query('ALTER TABLE stories ADD COLUMN IF NOT EXISTS read_count INTEGER DEFAULT 0;')
      )
      .catch((err) => {
        ensureTablePromise = null;
        throw err;
      });
  }
  return ensureTablePromise;
}

function buildReaderKey(userId, ip) {
  const numericUserId = Number(userId);
  if (Number.isInteger(numericUserId) && numericUserId > 0) {
    return `user:${numericUserId}`;
  }
  const normalizedIp = String(ip || 'unknown').trim() || 'unknown';
  const hash = crypto.createHash('sha256').update(normalizedIp).digest('hex').slice(0, 32);
  return `ip:${hash}`;
}

/**
 * Her kullanıcı (Web + Mobil ortak) her kitabın her bölümünü en fazla 1 kez okunma sayısına ekler.
 * @returns {Promise<{ found: boolean, incremented: boolean, alreadyRead: boolean, readCount: number }>}
 */
async function recordUniqueChapterRead(pool, { storyId, chapterNumber = 1, userId = null, ip = '' }) {
  const sid = parseInt(storyId, 10);
  if (!Number.isInteger(sid) || sid <= 0) {
    return { found: false, incremented: false, alreadyRead: false, readCount: 0 };
  }

  const chNum = Math.max(1, parseInt(chapterNumber, 10) || 1);
  const readerKey = buildReaderKey(userId, ip);

  await ensureChapterReadsTable(pool);

  // Önce kitabın var olduğunu doğrula
  const storyCheck = await pool.query(
    'SELECT id, GREATEST(COALESCE(reads_count, 0), COALESCE(read_count, 0))::int AS read_count FROM stories WHERE id = $1',
    [sid]
  );
  if (storyCheck.rows.length === 0) {
    return { found: false, incremented: false, alreadyRead: false, readCount: 0 };
  }

  // Tekil kayıt: (story_id, chapter_number, reader_key) daha önce eklendiyse hiçbir şey yapma
  const insertRes = await pool.query(
    `INSERT INTO story_chapter_reads (story_id, chapter_number, reader_key)
     VALUES ($1, $2, $3)
     ON CONFLICT (story_id, chapter_number, reader_key) DO NOTHING
     RETURNING id`,
    [sid, chNum, readerKey]
  );

  if (insertRes.rows.length === 0) {
    return {
      found: true,
      incremented: false,
      alreadyRead: true,
      readCount: storyCheck.rows[0].read_count || 0,
    };
  }

  // İlk defa okunan bölüm -> hem reads_count hem read_count kolonlarını birlikte 1 artır
  const updateRes = await pool.query(
    `UPDATE stories
     SET reads_count = GREATEST(COALESCE(reads_count, 0), COALESCE(read_count, 0)) + 1,
         read_count  = GREATEST(COALESCE(reads_count, 0), COALESCE(read_count, 0)) + 1
     WHERE id = $1
     RETURNING GREATEST(COALESCE(reads_count, 0), COALESCE(read_count, 0))::int AS read_count`,
    [sid]
  );

  return {
    found: true,
    incremented: true,
    alreadyRead: false,
    readCount: updateRes.rows[0]?.read_count ?? (storyCheck.rows[0].read_count || 0) + 1,
  };
}

module.exports = {
  ensureChapterReadsTable,
  buildReaderKey,
  recordUniqueChapterRead,
};
