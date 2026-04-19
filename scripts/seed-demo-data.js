/**
 * Inserts the same demo books as library_data.sql when `resources` is empty.
 * Run from project root: npm run seed
 *
 * Requires: schema from library_system.sql (or equivalent), .env DB_* correct.
 */
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const pool = require("../src/config/database");

/** Mirrors library_data.sql (resources block); ISBNs must stay in sync with that file. */
const DEMO_RESOURCES = [
  {
    title: "The Little Prince（小王子）",
    author: "Antoine de Saint-Exupéry（聖修伯里）",
    cover_url: "/covers/the-little-prince.png",
    isbn: "9780486282120",
    description:
      "English full text (Project Gutenberg). Local cover image.(ISBN 9780486282120)",
    type: 1,
    file_url: "https://www.gutenberg.org/files/65199/65199-0.txt",
    file_format: "TXT",
    total_copies: 4,
    status: 1
  },
  {
    title: "Pride and Prejudice",
    author: "Jane Austen",
    cover_url: "/covers/pride-and-prejudice.jpg",
    isbn: "9780141439518",
    description: "Public domain novel (Gutenberg). Cover from Open Library (ISBN 9780141439518).",
    type: 1,
    file_url: "https://www.gutenberg.org/files/1342/1342-0.txt",
    file_format: "TXT",
    total_copies: 3,
    status: 1
  },
  {
    title: "Frankenstein",
    author: "Mary Shelley",
    cover_url: "/covers/frankenstein.jpg",
    isbn: "9780486282114",
    description: "Public domain (Gutenberg). Cover from Open Library (ISBN 9780486282114).",
    type: 1,
    file_url: "https://www.gutenberg.org/files/84/84-0.txt",
    file_format: "TXT",
    total_copies: 2,
    status: 1
  },
  {
    title: "Moby-Dick",
    author: "Herman Melville",
    cover_url: "/covers/moby-dick.jpg",
    isbn: "9780142437247",
    description: "Public domain (Gutenberg). Cover from Open Library (ISBN 9780142437247).",
    type: 1,
    file_url: "https://www.gutenberg.org/files/2701/2701-0.txt",
    file_format: "TXT",
    total_copies: 5,
    status: 1
  },
  {
    title: "PLDI 2009 Sample (pdf.js)",
    author: "Mozilla / Adobe Systems",
    cover_url: "/covers/pldi-2009.jpg",
    isbn: "9780596517748",
    description: "Mozilla pdf.js sample PDF. Cover: Open Library (ISBN 9780596517748, JS-related).",
    type: 2,
    file_url: "https://mozilla.github.io/pdf.js/web/compressed.tracemonkey-pldi-09.pdf",
    file_format: "PDF",
    total_copies: 1,
    status: 1
  },
  {
    title: "Attention Is All You Need",
    author: "Vaswani et al.",
    cover_url: "/covers/attention-transformer.jpg",
    isbn: "9780262035613",
    description: "arXiv paper. Cover: Open Library (ISBN 9780262035613), deep learning).",
    type: 2,
    file_url: "https://arxiv.org/pdf/1706.03762.pdf",
    file_format: "PDF",
    total_copies: 2,
    status: 1
  }
];

async function main() {
  const client = await pool.connect();
  try {
    const { rows } = await client.query("SELECT COUNT(*)::int AS c FROM resources");
    const n = rows[0]?.c ?? 0;
    if (n > 0) {
      console.log(`Resources table already has ${n} row(s). Nothing to do.`);
      return;
    }

    console.log("Inserting demo resources…");
    await client.query("BEGIN");
    for (const r of DEMO_RESOURCES) {
      await client.query(
        `INSERT INTO resources (
          title, author, cover_url, isbn, description, type,
          file_url, file_format, total_copies, status, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, NOW())`,
        [
          r.title,
          r.author,
          r.cover_url,
          r.isbn,
          r.description,
          r.type,
          r.file_url,
          r.file_format,
          r.total_copies,
          r.status
        ]
      );
    }
    await client.query("COMMIT");
    console.log(`Done. Inserted ${DEMO_RESOURCES.length} books. Refresh http://localhost:${process.env.PORT || 3000}`);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (String(err.message || "").includes("relation") && String(err.message || "").includes("does not exist")) {
      console.error(
        "\nThe `resources` table was not found. Create the schema first, e.g.:\n" +
          "  psql -U postgres -d postgres -f library_system.sql\n"
      );
    }
    throw err;
  } finally {
    client.release();
  }
}

main()
  .catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  })
  .finally(() => pool.end());
