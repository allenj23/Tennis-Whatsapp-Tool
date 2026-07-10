const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

describe('templates.update', () => {
  it('updates existing template with new name/body', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-templates-test-'));
    const cwd = process.cwd();
    process.chdir(tmpDir);

    try {
      delete require.cache[require.resolve('../src/templates')];
      const templates = require('../src/templates');
      const created = templates.add({ name: 'ישן', body: 'טקסט ישן', icon: '💬' });

      const updated = templates.update(created.id, { name: 'חדש', body: 'טקסט חדש' });
      const all = templates.getAll();
      const same = all.find((t) => t.id === created.id);

      assert.equal(updated.id, created.id);
      assert.equal(updated.name, 'חדש');
      assert.equal(updated.body, 'טקסט חדש');
      assert.equal(same.name, 'חדש');
      assert.equal(same.body, 'טקסט חדש');
    } finally {
      process.chdir(cwd);
      fs.rmSync(tmpDir, { recursive: true, force: true });
      delete require.cache[require.resolve('../src/templates')];
    }
  });

  it('throws when template id does not exist', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-templates-test-'));
    const cwd = process.cwd();
    process.chdir(tmpDir);

    try {
      delete require.cache[require.resolve('../src/templates')];
      const templates = require('../src/templates');
      assert.throws(
        () => templates.update('missing-id', { name: 'x', body: 'y' }),
        /Template not found\./
      );
    } finally {
      process.chdir(cwd);
      fs.rmSync(tmpDir, { recursive: true, force: true });
      delete require.cache[require.resolve('../src/templates')];
    }
  });

  it('throws when updated name/body are empty', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-templates-test-'));
    const cwd = process.cwd();
    process.chdir(tmpDir);

    try {
      delete require.cache[require.resolve('../src/templates')];
      const templates = require('../src/templates');
      const created = templates.add({ name: 'שם', body: 'תוכן', icon: '💬' });

      assert.throws(
        () => templates.update(created.id, { name: '   ', body: 'תוכן' }),
        /Template name is required\./
      );
      assert.throws(
        () => templates.update(created.id, { name: 'שם', body: '   ' }),
        /Template message is required\./
      );
    } finally {
      process.chdir(cwd);
      fs.rmSync(tmpDir, { recursive: true, force: true });
      delete require.cache[require.resolve('../src/templates')];
    }
  });
});
