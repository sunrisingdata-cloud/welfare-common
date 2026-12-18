// 비밀번호를 화면에 보이지 않게 터미널에서 묻는다(make_key·sign_manifest 공용)
module.exports = function askPassword(q) {
  return new Promise((res, rej) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) return rej(new Error('터미널에서 직접 실행해 주세요(비밀번호를 입력받아야 합니다).'));
    process.stdout.write(q);
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    let pw = '';
    const on = (chunk) => {
      for (const c of chunk) {
        if (c === '\r' || c === '\n') { stdin.setRawMode(false); stdin.pause(); stdin.removeListener('data', on); process.stdout.write('\n'); return res(pw); }
        if (c === '\u0003') process.exit(1);
        if (c === '\u007f' || c === '\b') pw = pw.slice(0, -1); else pw += c;
      }
    };
    stdin.on('data', on);
  });
};
