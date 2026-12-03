import csv, json
from pathlib import Path

root = Path(r'D:\iT\dsh-recall-readonly-round6-patch-20261203')
res = json.loads((root / 'tests' / 'results.json').read_text(encoding='utf-8'))['results']

r6_class = {
    'R6-01': '第五轮保留：search 不覆盖 snapshot',
    'R6-02': '第五轮保留：snapshot 成功更新 preview',
    'R6-03': '第五轮保留：forget 后刷新',
    'R6-04': '第五轮保留：clear 后刷新',
    'R6-05': '第五轮保留：consolidate 后刷新',
    'R6-06': '第五轮保留：刷新后不用旧 facts',
    'R6-07': '第五轮保留：刷新失败 fail-closed',
    'R6-08': '第五轮保留：最终渲染只显示最新 facts',
    'R6-09': '第五轮保留：普通加载 snapshot 失败',
    'R6-10': '第五轮保留：error 不因内存旧 preview 回退',
    'R6-11': '第五轮保留：forget 失败 error',
    'R6-12': '第五轮保留：clear 失败 error',
    'R6-13': '第五轮保留：consolidate 失败 error',
    'R6-14': '第五轮保留：失败后重试成功',
    'R6-15': '第五轮保留：切换对话不串 facts',
    'R6-16': '第五轮保留：整体加载失败且无有效 key 空状态',
    'R6-17': 'R6 新增类1：初始空 selection 无有效 key 空状态',
    'R6-18': 'R6 新增类2：初始空 selection 有有效 key 显式 snapshot',
    'R6-19': 'R6 新增类3：初始 snapshot 失败 error',
    'R6-20': 'R6 新增类4：旧 featureData.memoryHub 不再作为 facts 来源',
    'R6-21': 'R6 新增类5：error 下 selection 失效改选新 key 并 loading',
    'R6-22': 'R6 新增类6：knownChats 为空空状态',
    'R6-23': 'R6 新增类7：A→B 切换只显示 B',
    'R6-24': 'R6 新增类8：A 慢响应晚于 B 不覆盖',
    'R6-25': 'R6 新增类9：B 失败 error 不串 A',
    'R6-26': 'R6 新增类10：B 重试成功',
    'R6-27': 'R6 新增类11：forget/clear/consolidate 刷新失败',
    'R6-28': 'R6 新增类12：无有效 key 空状态优先于 error',
}
r7_class = {
    'R7-25': '正向1：换上红色连衣裙',
    'R7-26': '正向2：换成蓝色衣服',
    'R7-27': '正向3：请穿上白色衬衫',
    'R7-28': '反向1：疑问句',
    'R7-29': '反向2：评价疑问',
    'R7-30': '反向3：评价',
    'R7-31': '反向4：偏好',
    'R7-32': '反向5：假设',
    'R7-33': '反向6：否定',
    'R7-34': '反向7：否定换装',
    'R7-35': '反向8：观看请求',
    'R7-36': '反向9：适合性疑问',
    'R7-37': '反向10：评价疑问',
    'R7-38': '反向11：假设',
}

def write(name, header, rows):
    with (root / name).open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)

r6 = [x for x in res if x['suite'] == 'R6_frontend']
write('R6_FRONTEND_TEST_MATRIX.csv',
      ['id', 'class', 'scenario', 'expected', 'actual', 'pass', 'detail'],
      [[x['id'], r6_class.get(x['id'], ''), x['name'], '最终渲染符合 fail-closed 规则', x['detail'], 'PASS' if x['pass'] else 'FAIL', x['detail']] for x in r6])

r7 = [x for x in res if x['suite'] == 'R7_owner_request']
write('R7_OWNER_REQUEST_TEST_MATRIX.csv',
      ['id', 'class', 'scenario', 'expected', 'actual', 'pass', 'detail'],
      [[x['id'], r7_class.get(x['id'], ''), x['name'], '仅明确换装命令写盘；其余不写盘', x['detail'], 'PASS' if x['pass'] else 'FAIL', x['detail']] for x in r7])

reg = [x for x in res if x['suite'] == 'regression']
write('REGRESSION_TEST_MATRIX.csv',
      ['id', 'scenario', 'expected', 'actual', 'pass', 'detail'],
      [[x['id'], x['name'], '保留既有行为与生产边界', x['detail'], 'PASS' if x['pass'] else 'FAIL', x['detail']] for x in reg])

print({'r6': len(r6), 'r7_owner': len(r7), 'regression': len(reg), 'total': len(res)})
