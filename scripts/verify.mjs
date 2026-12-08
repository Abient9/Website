import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PROJECT_ROOT = path.resolve(import.meta.dirname, '..');
const SHOTS_DIR = path.join(PROJECT_ROOT, '.verify-shots');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function startPreviewServer() {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['vite', 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'],
      { cwd: PROJECT_ROOT, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' }
    );
    const timer = setTimeout(() => reject(new Error('Preview server timed out')), 15000);
    proc.stdout.on('data', (chunk) => {
      if (chunk.toString().includes(String(PORT))) {
        clearTimeout(timer);
        resolve(proc);
      }
    });
  });
}

async function run() {
  const server = await startPreviewServer();
  const browser = await chromium.launch({ channel: 'chrome', headless: true });

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
    });

    // === 1. MIGRATION TEST WITH OLD-FORMAT SAMPLE DATA ===
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 30000 });
    const legacySample = [
      {
        id: 'old-book-1',
        kind: 'book',
        section: 'cybersec',
        title: 'Threat Modeling',
        subtitleOrAuthor: 'Adam Shostack',
        tag: 'ARCH',
        content: 'STRIDE covers spoofing and tampering.',
        bookStatus: 'Completed',
        updatedAt: '2026-11-20',
      },
      {
        id: 'old-note-1',
        kind: 'note',
        section: 'cybersec',
        title: 'eBPF Tracepoint',
        subtitleOrAuthor: 'Kernel',
        tag: 'LINUX',
        content: 'Avoid kprobes on unstable syscall ABIs.',
        snippet: 'sudo bpftrace -l "tracepoint:syscalls:*"',
        updatedAt: '2026-11-28',
      },
      {
        id: 'old-note-2',
        kind: 'note',
        section: 'ethical-hacking',
        title: 'SUID Audit',
        subtitleOrAuthor: 'PrivEsc',
        tag: 'LINUX',
        content: 'Check binaries with SUID bit.',
        snippet: 'find / -perm -4000 2>/dev/null',
        updatedAt: '2026-11-25',
      },
    ];

    await page.evaluate((data) => {
      localStorage.removeItem('cybervault-research-v2-backup');
      localStorage.setItem('cybervault-research-v2', JSON.stringify(data));
    }, legacySample);

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(500);

    const migrationResult = await page.evaluate(() => {
      const backup = localStorage.getItem('cybervault-research-v2-backup');
      const migrated = JSON.parse(localStorage.getItem('cybervault-research-v2') || '[]');
      return {
        hasBackup: Boolean(backup),
        bookCount: migrated.length,
        bookTitles: migrated.map((b) => b.title),
        threatNotes: migrated.find((b) => b.title === 'Threat Modeling')?.notes ?? [],
        csGeneralNotes: migrated.find((b) => b.id === 'general-notes-cybersec')?.notes ?? [],
        ehGeneralNotes: migrated.find((b) => b.id === 'general-notes-ethical-hacking')?.notes ?? [],
      };
    });
    console.log('Migration result:', JSON.stringify(migrationResult, null, 2));

    if (
      !migrationResult.hasBackup ||
      migrationResult.bookCount !== 3 ||
      migrationResult.threatNotes[0]?.title !== 'Book notes' ||
      migrationResult.csGeneralNotes[0]?.code !== 'sudo bpftrace -l "tracepoint:syscalls:*"' ||
      migrationResult.ehGeneralNotes[0]?.title !== 'SUID Audit'
    ) {
      throw new Error('Migration verification failed!');
    }

    // === 2. FRESH BOOK + INLINE NOTES FLOW ===
    await page.evaluate(() => {
      localStorage.removeItem('cybervault-research-v2');
      localStorage.removeItem('cybervault-research-v2-backup');
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.click('[data-nav-id="my-research"]');
    await page.waitForTimeout(450);

    // Confirm no ADD NOTE button in section headers
    if ((await page.locator('#cyber-sec-research button:has-text("ADD NOTE")').count()) > 0) {
      throw new Error('ADD NOTE should not be in section headers');
    }

    // Add Book in Ethical Hacking
    await page.click('#ethical-hacking button:has-text("ADD BOOK")');
    await page.waitForTimeout(300);
    const addingLabel = await page.textContent('#add-book-modal-title >> xpath=..');
    if (!addingLabel?.includes('Adding to: Ethical Hacking')) {
      throw new Error(`Expected "Adding to: Ethical Hacking", got ${addingLabel}`);
    }
    await page.fill('#book-title-input', 'Black Hat Python');
    await page.fill('#book-author-input', 'Justin Seitz');
    await page.click('button:has-text("SAVE BOOK")');
    await page.waitForTimeout(300);

    // Card shows "0 notes" and no excerpt
    const cardText = await page.textContent('article:has-text("Black Hat Python")');
    if (!cardText?.includes('0 notes') || !cardText?.includes('READING')) {
      throw new Error(`Unexpected book card text: ${cardText}`);
    }

    // Open Book Drawer -> Empty state -> Add 2 notes (one with code snippet)
    await page.click('article:has-text("Black Hat Python")');
    await page.waitForTimeout(350);
    if (!(await page.isVisible('text=No notes in this book yet.'))) {
      throw new Error('Expected empty state in new book drawer');
    }

    // Note 1 (with code)
    await page.click('aside button:has-text("ADD NOTE")');
    await page.fill('#inline-note-title', 'Raw Socket Sniffer');
    await page.fill('#inline-note-content', 'Capture IP headers with AF_INET raw sockets.');
    await page.click('button:has-text("+ Add code snippet")');
    await page.fill('#inline-note-code', 'socket.socket(socket.AF_INET, socket.SOCK_RAW, socket.IPPROTO_IP)');
    await page.click('aside button:has-text("Save note")');
    await page.waitForTimeout(250);

    // Note 2 (plain)
    await page.click('aside button:has-text("ADD NOTE")');
    await page.fill('#inline-note-title', 'Chapter 3 Notes');
    await page.fill('#inline-note-content', 'Scapy ARP spoofing basics.');
    await page.click('aside button:has-text("Save note")');
    await page.waitForTimeout(250);

    if (!(await page.isVisible('h4:has-text("Notes (2)")'))) {
      throw new Error('Expected Notes (2) heading');
    }

    // Expand Note 1, copy code, edit note, delete note + undo
    await page.click('aside button:has-text("Raw Socket Sniffer")');
    await page.waitForTimeout(200);
    await page.click('aside button:has-text("COPY")');
    await page.click('aside button:has-text("Edit")');
    await page.fill('aside form input[type="text"]', 'Raw Socket Sniffer v2');
    await page.click('aside form button:has-text("Save note")');
    await page.waitForTimeout(200);
    if (!(await page.isVisible('text=Raw Socket Sniffer v2'))) {
      throw new Error('Edited note title not saved');
    }

    // Delete Note 2 & Undo
    await page.click('aside button:has-text("Chapter 3 Notes")');
    await page.waitForTimeout(150);
    await page.click('aside button[aria-label="Delete note Chapter 3 Notes"]');
    await page.waitForTimeout(250);
    if (!(await page.isVisible('button:has-text("UNDO")'))) {
      throw new Error('Undo toast did not appear on note delete');
    }
    await page.click('button:has-text("UNDO")');
    await page.waitForTimeout(250);

    // Change book status to Completed
    await page.selectOption('#drawer-book-status', 'Completed');
    await page.waitForTimeout(200);
    await page.click('aside button[aria-label="Close drawer"]');
    await page.waitForTimeout(300);

    const updatedCardText = await page.textContent('article:has-text("Black Hat Python")');
    if (!updatedCardText?.includes('2 notes') || !updatedCardText?.includes('COMPLETED')) {
      throw new Error(`Book card did not reflect 2 notes / COMPLETED: ${updatedCardText}`);
    }

    // Delete Book & Undo
    await page.click('button[aria-label="Delete Black Hat Python"]');
    await page.waitForTimeout(250);
    await page.click('button:has-text("UNDO")');
    await page.waitForTimeout(250);
    if (!(await page.isVisible('text=Black Hat Python'))) {
      throw new Error('Undo did not restore deleted book');
    }

    // === 3. OVERVIEW HOMEPAGE SCROLL CHECK ACROSS 1280x720, 768x1024, 390x844 ===
    for (const vp of [
      { width: 1280, height: 720, name: 'desktop' },
      { width: 768, height: 1024, name: 'tablet' },
      { width: 390, height: 844, name: 'mobile' },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(`${BASE_URL}/#overview`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);

      // Scroll through entire homepage
      const docHeight = await page.evaluate(() => document.body.scrollHeight);
      for (let y = 0; y <= docHeight; y += 500) {
        await page.evaluate((pos) => window.scrollTo(0, pos), y);
        await page.waitForTimeout(150);
      }
      await page.waitForTimeout(350);

      const checks = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        hasGlance: Boolean(document.getElementById('glance-heading')),
        hasJumpBack: Boolean(document.getElementById('jump-back-heading')),
        hasInside: Boolean(document.getElementById('inside-heading')),
        hasTip: Boolean(document.getElementById('tip-heading')),
        footerText: document.querySelector('footer')?.textContent?.trim() ?? '',
      }));
      console.log(`Overview ${vp.name}:`, checks);
      if (
        checks.overflow ||
        !checks.hasGlance ||
        !checks.hasJumpBack ||
        !checks.hasInside ||
        !checks.hasTip ||
        !checks.footerText.includes('Cyber Vault // Personal Security Research & Notes')
      ) {
        throw new Error(`Overview check failed on ${vp.name}: ${JSON.stringify(checks)}`);
      }
      await page.screenshot({ path: path.join(SHOTS_DIR, `overview-${vp.name}.png`) });
    }

    if (consoleErrors.length || pageErrors.length || failedRequests.length) {
      throw new Error(
        `Runtime errors:\nConsole: ${JSON.stringify(consoleErrors)}\nPage: ${JSON.stringify(
          pageErrors
        )}\nNetwork: ${JSON.stringify(failedRequests)}`
      );
    }

    console.log('ALL CHANGE 1, 2, 3 PLAYWRIGHT CHECKS PASSED CLEANLY!');
  } finally {
    await browser.close();
    if (process.platform === 'win32' && server.pid) {
      spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      server.kill();
    }
  }
  process.exit(0);
}

run().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
