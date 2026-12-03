import csv, json
from pathlib import Path

root = Path(r'D:\iT\dsh-recall-readonly-round7-patch-20261203')
res = json.loads((root / 'tests' / 'results.json').read_text(encoding='utf-8'))['results']

r6_class = {
    'R6-01': '第六轮保留：search 不覆盖 snapshot',
    'R6-02': '第六轮保留：snapshot 成功更新 preview',
    'R6-03': '第六轮保留：forget 后刷新',
    'R6-04': '第六轮保留：clear 后刷新',
    'R6-05': '第六轮保留：consolidate 后刷新',
    'R6-06': '第六轮保留：刷新后不用旧 facts',
    'R6-07': '第六轮保留：刷新失败 fail-closed（断言已适配抛错）',
    'R6-08': '第六轮保留：最终渲染只显示最新 facts',
    'R6-09': '第六轮保留：普通加载 snapshot 失败',
    'R6-10': '第六轮保留：error 不因旧 preview 回退',
    'R6-11': '第六轮保留：forget 失败 error（断言已适配抛错）',
    'R6-12': '第六轮保留：clear 失败 error（断言已适配抛错）',
    'R6-13': '第六轮保留：consolidate 失败 error（断言已适配抛错）',
    'R6-14': '第六轮保留：失败后重试成功',
    'R6-15': '第六轮保留：切换对话不串 facts',
    'R6-16': '第六轮保留：整体加载失败无有效 key 空状态',
    'R6-17': '第六轮保留：初始空 selection 无有效 key 空状态',
    'R6-18': '第六轮保留：初始空 selection 有有效 key 显式 snapshot',
    'R6-19': '第六轮保留：初始 snapshot 失败 error',
    'R6-20': '第六轮保留：旧 featureData.memoryHub 不作为 facts 来源',
    'R6-21': '第六轮保留：error 下 selection 失效改选新 key',
    'R6-22': '第六轮保留：knownChats 为空空状态',
    'R6-23': '第六轮保留：A→B 只显示 B',
    'R6-24': '第六轮保留：A 慢响应不覆盖 B',
    'R6-25': '第六轮保留：B 失败不串 A',
    'R6-26': '第六轮保留：B 重试成功',
    'R6-27': '第六轮保留：三种写操作刷新失败 fail-closed（断言已适配抛错）',
    'R6-28': '第六轮保留：无有效 key 空状态优先',
    'R6-29': '第七轮新增：forget 成功但 snapshot 失败不提示成功',
    'R6-30': '第七轮新增：clear 成功但 snapshot 失败不提示成功',
    'R6-31': '第七轮新增：consolidate 成功但 snapshot 失败不提示成功',
    'R6-32': '第七轮新增：三种写操作刷新成功均提示成功',
    'R6-33': '第七轮新增：快速切换 key 后旧写操作不影响新 key',
    'R6-34': '第七轮新增：knownChats 为空空状态且不误报成功',
    'R6-35': '第七轮新增：snapshot 失败后点击重试恢复 ready',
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
        w = csv.writer(f); w.writerow(header); w.writerows(rows)

r6 = [x for x in res if x['suite'] == 'R6_frontend']
toast_map = {
    'R6-29': '最新记忆快照读取失败，请重试',
    'R6-30': '最新记忆快照读取失败，请重试',
    'R6-31': '最新记忆快照读取失败，请重试',
    'R6-32': 'forget=已停止召回这条记忆；clear=已停止召回本对话的已有记忆；consolidate=整理结束，可查看反思与来源',
    'R6-33': '(无成功提示)',
    'R6-34': '暂无可查看的对话记忆',
    'R6-35': '(snapshot 重试成功；无写操作成功提示)',
}
write('R6_WRITE_REFRESH_TEST_MATRIX.csv',
      ['id', 'class', 'scenario', 'expected', 'actual', 'toast', 'pass', 'detail'],
      [[x['id'], r6_class.get(x['id'], ''), x['name'], '只按当前 key 的显式 snapshot 成功判定', x['detail'], toast_map.get(x['id'], ''), 'PASS' if x['pass'] else 'FAIL', x['detail']] for x in r6])

r7 = [x for x in res if x['suite'] == 'R7_owner_request']
write('R7_OWNER_REQUEST_TEST_MATRIX.csv',
      ['id', 'class', 'scenario', 'expected', 'actual', 'pass', 'detail'],
      [[x['id'], r7_class.get(x['id'], ''), x['name'], '仅明确换装命令写盘；其余不写盘', x['detail'], 'PASS' if x['pass'] else 'FAIL', x['detail']] for x in r7])

reg = [x for x in res if x['suite'] == 'regression']
write('REGRESSION_TEST_MATRIX.csv',
      ['id', 'scenario', 'expected', 'actual', 'pass', 'detail'],
      [[x['id'], x['name'], '保留既有行为与生产边界', x['detail'], 'PASS' if x['pass'] else 'FAIL', x['detail']] for x in reg])
print({'r6': len(r6), 'new_r6': sum(1 for x in r6 if 29 <= int(x['id'].split('-')[1]) <= 35), 'r7_owner': len(r7), 'regression': len(reg), 'total': len(res)})
