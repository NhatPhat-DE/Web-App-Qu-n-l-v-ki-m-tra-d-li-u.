import { useMemo, useRef, useState } from 'react'
import { Check, LoaderCircle, Sparkles } from 'lucide-react'
import { createRule } from '../api/rules'
import type { QualityRule, RuleInput } from '../api/rules'
import type { CatalogEntry } from './api'
import { getRules } from './api'
import { Badge, Button, Dialog, Empty, LoadState, Notice, number, ruleLabels, useLoad } from './ui'

const EMAIL_PATTERN = '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}'
const PHONE_PATTERN = '^(0|\\+84)[0-9]{8,10}$'

interface SuggestedRule {
  key: string
  reason: string
  rule: RuleInput
}

function normalizeCol(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
}

function buildSuggestions(dataset: CatalogEntry, existing: QualityRule[]): SuggestedRule[] {
  const existingSig = new Set(
    existing.map(r => `${r.rule_type}:${[...r.columns].sort().join(',')}`),
  )
  const out: SuggestedRule[] = []
  const add = (key: string, reason: string, rule: RuleInput) => {
    const sig = `${rule.rule_type}:${[...rule.columns].sort().join(',')}`
    if (existingSig.has(sig)) return
    existingSig.add(sig)
    out.push({ key, reason, rule })
  }

  for (const col of dataset.columns) {
    const norm = normalizeCol(col.name)
    const dtype = (col.data_type ?? '').toLowerCase()

    const isIdLike =
      norm === 'id' ||
      norm.startsWith('ma_') ||
      norm.endsWith('_id') ||
      norm.endsWith('_code') ||
      norm === 'code' ||
      norm === 'sku'
    const isEmail = norm.includes('email') || norm === 'mail'
    const isPhone =
      norm.includes('phone') ||
      norm.includes('sdt') ||
      norm.includes('dien_thoai') ||
      norm.includes('mobile') ||
      norm === 'tel'
    const isName =
      norm === 'name' ||
      norm === 'ten' ||
      norm.startsWith('ten_') ||
      norm.includes('ho_ten') ||
      norm === 'title'
    const isNonNegativeNumeric =
      dtype === 'integer' ||
      dtype === 'decimal' ||
      dtype === 'number' ||
      /(so_luong|ton_kho|gia|tien|amount|price|qty|quantity|total|revenue|doanh_thu|chi_phi)/.test(norm)

    if (isIdLike) {
      add(`req:${col.name}`, 'Cột mã định danh thường không được phép trống.', {
        name: `${col.name} không được thiếu`,
        rule_type: 'required',
        columns: [col.name],
        config: {},
        is_active: true,
      })
      add(`uniq:${col.name}`, 'Cột mã định danh cần đảm bảo duy nhất trong từng đợt.', {
        name: `${col.name} không được trùng`,
        rule_type: 'unique',
        columns: [col.name],
        config: {},
        is_active: true,
      })
    } else if (isName) {
      add(`req:${col.name}`, 'Cột tên/tiêu đề thường là thông tin bắt buộc.', {
        name: `${col.name} không được thiếu`,
        rule_type: 'required',
        columns: [col.name],
        config: {},
        is_active: true,
      })
    }

    if (isEmail) {
      add(`email:${col.name}`, 'Phát hiện tên cột chứa email — kiểm tra định dạng chuẩn.', {
        name: `${col.name} đúng định dạng email`,
        rule_type: 'pattern',
        columns: [col.name],
        config: { pattern: EMAIL_PATTERN, dialect: 're2-v1' },
        is_active: true,
      })
    }

    if (isPhone) {
      add(`phone:${col.name}`, 'Phát hiện cột số điện thoại — kiểm tra đầu số 0 hoặc +84.', {
        name: `${col.name} đúng định dạng SĐT`,
        rule_type: 'pattern',
        columns: [col.name],
        config: { pattern: PHONE_PATTERN, dialect: 're2-v1' },
        is_active: true,
      })
    }

    if (isNonNegativeNumeric && !isIdLike && !isPhone) {
      add(`range:${col.name}`, 'Cột giá trị số/số lượng/tiền tệ — kiểm tra không âm (0 → 1.000.000.000).', {
        name: `${col.name} không âm`,
        rule_type: 'numeric_range',
        columns: [col.name],
        config: { min: '0', max: '1000000000' },
        is_active: true,
      })
    }
  }

  return out
}

export default function SmartRuleSuggestionsDialog({
  dataset,
  batchId,
  close,
  saved,
}: {
  dataset: CatalogEntry
  batchId?: number
  close: () => void
  saved: () => void
}) {
  const existing = useLoad(signal => getRules(dataset.id, signal, batchId), [dataset.id, batchId])
  const suggestions = useMemo(
    () => (existing.data ? buildSuggestions(dataset, existing.data) : []),
    [dataset, existing.data],
  )
  const [selected, setSelected] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)

  const isChecked = (key: string) => (key in selected ? selected[key] : true)
  const chosen = suggestions.filter(s => isChecked(s.key))

  function toggle(key: string) {
    setSelected(prev => ({ ...prev, [key]: !(key in prev ? prev[key] : true) }))
  }

  function setAll(value: boolean) {
    setSelected(Object.fromEntries(suggestions.map(s => [s.key, value])))
  }

  async function apply() {
    if (lock.current || !chosen.length) return
    lock.current = true
    setBusy(true)
    setError('')
    let created = 0
    try {
      for (const item of chosen) {
        await createRule(dataset.id, item.rule, undefined, batchId)
        created += 1
      }
      close()
      saved()
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : 'Chưa tạo được toàn bộ quy tắc gợi ý.'
      setError(created > 0 ? `Đã tạo ${created}/${chosen.length} quy tắc; gặp lỗi tiếp theo: ${msg}` : msg)
      if (created > 0) saved()
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <Dialog
      title="Gợi ý quy tắc nhanh từ cấu trúc cột"
      description={`${dataset.name} · ${batchId ? 'Áp dụng cho đợt hiện tại' : 'Lưu vào quy tắc mẫu của bộ dữ liệu'}`}
      onClose={close}
      busy={busy}
      wide
    >
      <LoadState loading={existing.loading} error={existing.error} retry={existing.reload} />
      {error && <Notice kind="error">{error}</Notice>}
      {existing.data &&
        (!suggestions.length ? (
          <Empty
            title="Chưa có gợi ý quy tắc mới"
            text="Các cột đã có quy tắc tương ứng hoặc chưa nhận diện được mẫu tên cột phổ biến (mã/ID, tên, email, SĐT, số lượng/giá tiền). Bạn vẫn có thể thêm quy tắc thủ công."
          />
        ) : (
          <div className="form-stack">
            <div className="mvp-suggest-toolbar">
              <span>
                Đề xuất <strong>{number(suggestions.length)}</strong> quy tắc chưa có trong phạm vi này (đang chọn{' '}
                <strong>{number(chosen.length)}</strong>).
              </span>
              <div className="button-row">
                <Button tone="ghost" disabled={busy} onClick={() => setAll(true)}>
                  Chọn tất cả
                </Button>
                <Button tone="ghost" disabled={busy} onClick={() => setAll(false)}>
                  Bỏ chọn
                </Button>
              </div>
            </div>
            <ul className="mvp-suggest-list">
              {suggestions.map(item => {
                const checked = isChecked(item.key)
                return (
                  <li key={item.key} className={`mvp-suggest-item ${checked ? 'is-checked' : ''}`}>
                    <label>
                      <input type="checkbox" checked={checked} disabled={busy} onChange={() => toggle(item.key)} />
                      <div className="mvp-suggest-copy">
                        <div className="mvp-suggest-top">
                          <strong>{item.rule.name}</strong>
                          <Badge tone="neutral">{ruleLabels[item.rule.rule_type] ?? item.rule.rule_type}</Badge>
                          <code>{item.rule.columns.join(' + ')}</code>
                        </div>
                        <small>{item.reason}</small>
                      </div>
                    </label>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      <div className="dialog-footer">
        <Button disabled={busy} onClick={close}>
          Đóng
        </Button>
        {suggestions.length > 0 && (
          <Button tone="primary" disabled={busy || !chosen.length} onClick={() => void apply()}>
            {busy ? <LoaderCircle className="spin" size={16} /> : <Sparkles size={16} />}
            {busy ? 'Đang tạo quy tắc…' : `Áp dụng ${number(chosen.length)} quy tắc`}
          </Button>
        )}
      </div>
    </Dialog>
  )
}
