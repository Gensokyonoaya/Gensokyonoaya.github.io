// 标签名会直接变成 URL 路径的一部分，所以不能包含会破坏路径的字符。
const UNSAFE = /[\/\\?#\u0000-\u001f]/;

export function assertSafeTag(value: string): void {
  if (value.trim() === '') {
    throw new Error('标签名不能为空');
  }
  if (UNSAFE.test(value)) {
    throw new Error('标签名不能包含 / \ ? # 或控制字符：' + value);
  }
  if (value.trim() !== value) {
    throw new Error('标签名首尾不能有空格：' + value);
  }
}
