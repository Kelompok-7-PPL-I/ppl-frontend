// Reporter Jest: cetak tabel ringkasan hasil per file tes + total.
const path = require("path");

const pad = (s, n) => String(s).padEnd(n);
const padL = (s, n) => String(s).padStart(n);

class TableReporter {
  onRunComplete(_contexts, results) {
    const rows = results.testResults
      .map((r) => {
        const t = r.testResults;
        return {
          file: path.basename(r.testFilePath),
          total: t.length,
          passed: t.filter((x) => x.status === "passed").length,
          failed: t.filter((x) => x.status === "failed").length,
          skipped: t.filter((x) => x.status === "pending" || x.status === "todo").length,
          time: ((r.perfStats.end - r.perfStats.start) / 1000).toFixed(2) + "s",
          ok: r.numFailingTests === 0 && !r.testExecError,
        };
      })
      .sort((a, b) => a.file.localeCompare(b.file));

    const w = Math.max(4, ...rows.map((r) => r.file.length));
    const line = `+-${"-".repeat(w)}-+-------+--------+--------+---------+--------+--------+`;
    const out = [];
    out.push("", "HASIL PENGUJIAN", line);
    out.push(`| ${pad("File", w)} | Total | Lulus  | Gagal  | Skip    | Waktu  | Status |`);
    out.push(line);
    for (const r of rows) {
      out.push(
        `| ${pad(r.file, w)} | ${padL(r.total, 5)} | ${padL(r.passed, 6)} | ${padL(r.failed, 6)} | ${padL(r.skipped, 7)} | ${padL(r.time, 6)} | ${pad(r.ok ? "PASS" : "FAIL", 6)} |`
      );
    }
    out.push(line);
    out.push(
      `| ${pad("TOTAL", w)} | ${padL(results.numTotalTests, 5)} | ${padL(results.numPassedTests, 6)} | ${padL(results.numFailedTests, 6)} | ${padL(results.numPendingTests, 7)} | ${padL(((Date.now() - results.startTime) / 1000).toFixed(2) + "s", 6)} | ${pad(results.numFailedTests === 0 && results.numFailedTestSuites === 0 ? "PASS" : "FAIL", 6)} |`
    );
    out.push(line, "");
    process.stderr.write(out.join("\n") + "\n");
  }
}

module.exports = TableReporter;
