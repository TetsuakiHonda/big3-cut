// テスト → ビルド（BASE=/big3-cut/）→ dist を gh-pages ブランチへ強制 push
import { execSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';

const run = (cmd, opts = {}) => execSync(cmd, { stdio: 'inherit', ...opts });
const remote = execSync('git remote get-url origin').toString().trim();

run('npm test');
run('npm run build', { env: { ...process.env, BASE: '/big3-cut/' } });

writeFileSync('dist/.nojekyll', '');
rmSync('dist/.git', { recursive: true, force: true });
const d = { cwd: 'dist' };
const name = execSync('git config user.name').toString().trim();
const email = execSync('git config user.email').toString().trim();
run('git init -q -b gh-pages', d);
run(`git -c user.name="${name}" -c user.email="${email}" add -A`, d);
run(`git -c user.name="${name}" -c user.email="${email}" commit -q -m "deploy"`, d);
run(`git push -f ${remote} gh-pages`, d);
rmSync('dist/.git', { recursive: true, force: true });
console.log('deployed');
