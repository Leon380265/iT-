import csv, json
from pathlib import Path

root = Path(r'D:\iT\dsh-recall-readonly-round9-patch-20261203')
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
    'R6-16': '第八轮修订：features 接口失败必须 error+重试，不得空状态',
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
    'R6-29': '第七轮保留：forget 成功但 snapshot 失败不提示成功',
    'R6-30': '第七轮保留：clear 成功但 snapshot 失败不提示成功',
    'R6-31': '第七轮保留：consolidate 成功但 snapshot 失败不提示成功',
    'R6-32': '第七轮保留：三种写操作刷新成功均提示成功',
    'R6-33': '第七轮保留：快速切换 key 后旧写操作不影响新 key',
    'R6-34': '第七轮保留：knownChats 为空空状态且不误报成功',
    'R6-35': '第七轮保留：snapshot 失败后点击重试恢复 ready',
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
r8_class = {
    'R8-01': 'features GET 失败：普通页面 error + 重试按钮',
    'R8-02': 'features GET 失败：不显示空列表',
    'R8-03': 'forget 成功但 features GET 失败：error 且不提示成功',
    'R8-04': 'clear 成功但 features GET 失败：error 且不提示成功',
    'R8-05': 'consolidate 成功但 features GET 失败：error 且不提示成功',
    'R8-06': 'features 恢复后重试：load + snapshot → ready',
    'R8-07': 'features 恢复但 knownChats 为空：idle 空状态',
    'R8-08': '真实有效空列表：正常空状态，不显示读取故障',
    'R8-09': 'featureData=null：绝不出现旧 facts',
    'R8-10': '快速切换 key 后重试：按新 key 恢复',
    'R8-11': '快速切换 key 后旧写操作：不覆盖新 key',
    'R8-12': '重试时 features 仍失败：保持 error 和重试按钮',
}

def write(name, header, rows):
    with (root / name).open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f); w.writerow(header); w.writerows(rows)

r6 = [x for x in res if x['suite'] == 'R6_frontend']
toast_map = {
    'R6-16': '对话记忆列表读取失败，请重试',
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

r8 = [x for x in res if x['suite'] == 'R8_features_fail_closed']
r8_toast = {
    'R8-01': '(无成功提示)',
    'R8-02': '(无成功提示)',
    'R8-03': '最新记忆快照读取失败，请重试',
    'R8-04': '最新记忆快照读取失败，请重试',
    'R8-05': '最新记忆快照读取失败，请重试',
    'R8-06': '(retry 成功，无写操作成功提示)',
    'R8-07': '(无成功提示；retry 返回 idle)',
    'R8-08': '(无成功提示)',
    'R8-09': '(无成功提示)',
    'R8-10': '(retry 成功，无写操作成功提示)',
    'R8-11': '(无成功提示)',
    'R8-12': '(抛错，无成功提示)',
}
write('R8_FEATURE_FAIL_CLOSED_TEST_MATRIX.csv',
      ['id', 'class', 'scenario', 'expected', 'actual', 'toast', 'pass', 'detail'],
      [[x['id'], r8_class.get(x['id'], ''), x['name'], 'featureData=null 与有效空列表严格区分', x['detail'], r8_toast.get(x['id'], ''), 'PASS' if x['pass'] else 'FAIL', x['detail']] for x in r8])

r7 = [x for x in res if x['suite'] == 'R7_owner_request']
write('R7_OWNER_REQUEST_TEST_MATRIX.csv',
      ['id', 'class', 'scenario', 'expected', 'actual', 'pass', 'detail'],
      [[x['id'], r7_class.get(x['id'], ''), x['name'], '仅明确换装命令写盘；其余不写盘', x['detail'], 'PASS' if x['pass'] else 'FAIL', x['detail']] for x in r7])

reg = [x for x in res if x['suite'] == 'regression']
write('REGRESSION_TEST_MATRIX.csv',
      ['id', 'scenario', 'expected', 'actual', 'pass', 'detail'],
      [[x['id'], x['name'], '保留既有行为与生产边界', x['detail'], 'PASS' if x['pass'] else 'FAIL', x['detail']] for x in reg])
print({'r6': len(r6), 'r8': len(r8), 'r7_owner': len(r7), 'regression': len(reg), 'total': len(res)})

r9 = [x for x in res if x['suite'] == 'R9_feature_schema']
r9_class = {
    'R9-01': '结构异常：knownChats 缺失',
    'R9-02': '结构异常：knownChats 为 null',
    'R9-03': '结构异常：knownChats 为字符串',
    'R9-04': '结构异常：features 顶层返回数组',
    'R9-05': '结构异常：knownChats 含非字符串成员',
    'R9-06': 'forget 后 features 结构异常：不得提示成功',
    'R9-07': 'clear 后 features 结构异常：不得提示成功',
    'R9-08': 'consolidate 后 features 结构异常：不得提示成功',
    'R9-09': 'consolidate 后有效空数组：idle，不提示整理成功',
    'R9-10': 'knownChats 有效空数组：正常空状态',
    'R9-11': '结构异常后恢复有效数组：重试重新 load 和 snapshot',
    'R9-12': '重试后仍返回异常结构：继续 error 并保留重试入口',
    'R9-13': '旧 snapshot 晚到但 features 结构已无效：不得进入 ready',
}
r9_toast = {
    'R9-01': '(无成功提示)', 'R9-02': '(无成功提示)', 'R9-03': '(无成功提示)',
    'R9-04': '(无成功提示)', 'R9-05': '(无成功提示)',
    'R9-06': '最新记忆快照读取失败，请重试',
    'R9-07': '最新记忆快照读取失败，请重试',
    'R9-08': '最新记忆快照读取失败，请重试',
    'R9-09': '(无成功提示；写入后进入 idle)',
    'R9-10': '(无成功提示)',
    'R9-11': '(retry 成功，无写操作成功提示)',
    'R9-12': '(抛错，无成功提示)',
    'R9-13': '(旧 snapshot 被拒绝，无成功提示)',
}
write('R9_FEATURE_SHAPE_TEST_MATRIX.csv',
      ['id', 'class', 'scenario', 'expected', 'actual', 'toast', 'pass', 'detail'],
      [[x['id'], r9_class.get(x['id'], ''), x['name'], '无效结构必须 error；有效空数组才 idle', x['detail'], r9_toast.get(x['id'], ''), 'PASS' if x['pass'] else 'FAIL', x['detail']] for x in r9])
print({'r6': len(r6), 'r8': len(r8), 'r9': len(r9), 'r7_owner': len(r7), 'regression': len(reg), 'total': len(res)})