/**
 * 移动文稿对话框。
 *
 * 点击移动按钮只打开对话框，不直接修改文稿位置。
 * 作者选择目标文件夹并确认后，文稿才移入该位置。
 */

import { Folder, FolderInput, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { folderPathLabel, moveDestinations } from '../../lib/folderPath'
import type { WriterDocument, WriterFolder } from '../../types'

interface MoveDocumentDialogProps {
  document: WriterDocument
  folders: WriterFolder[]
  /** 文稿当前所在文件夹，空值表示根目录。 */
  currentFolderId: string | null
  onConfirm: (folderId: string | null) => void
  onCancel: () => void
}

export function MoveDocumentDialog({
  document,
  folders,
  currentFolderId,
  onConfirm,
  onCancel,
}: MoveDocumentDialogProps) {
  /** undefined 表示尚未选择，null 表示根目录。 */
  const [selected, setSelected] = useState<string | null | undefined>(undefined)
  const firstTargetRef = useRef<HTMLInputElement>(null)
  const validCurrentId =
    currentFolderId && folders.some((folder) => folder.id === currentFolderId)
      ? currentFolderId
      : null
  const currentLabel =
    validCurrentId === null ? '根目录' : folderPathLabel(folders, validCurrentId)
  const destinations = useMemo(() => moveDestinations(folders), [folders])
  const firstAvailableId = destinations.find(
    (destination) => destination.id !== validCurrentId,
  )?.id
  const selectedFolderExists =
    selected === null ||
    (typeof selected === 'string' && folders.some((folder) => folder.id === selected))
  const canConfirm =
    selected !== undefined && selected !== validCurrentId && selectedFolderExists
  const selectedLabel =
    selected === undefined
      ? null
      : selected === null
        ? '根目录'
        : selectedFolderExists
          ? folderPathLabel(folders, selected)
          : null

  useEffect(() => {
    firstTargetRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  const submit = () => {
    if (!canConfirm || selected === undefined) return
    onConfirm(selected)
  }

  return (
    <div className="confirm-overlay" onPointerDown={onCancel}>
      <div
        className="confirm-dialog move-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="move-dialog-title"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="move-dialog-head">
          <div className="move-dialog-heading">
            <h2 className="confirm-title" id="move-dialog-title">
              移动文稿
            </h2>
            <p className="move-dialog-doc" title={document.title || '未命名文稿'}>
              {document.title || '未命名文稿'}
            </p>
          </div>
          <button
            type="button"
            className="move-dialog-close"
            onClick={onCancel}
            aria-label="关闭移动对话框"
            title="关闭"
          >
            <X size={14} strokeWidth={2} />
          </button>
        </div>

        <p className="move-dialog-current">
          当前位置：<span>{currentLabel}</span>
        </p>

        <fieldset className="move-dialog-fieldset">
          <legend className="move-dialog-legend">选择目标文件夹</legend>
          <div className="move-destination-list">
            {destinations.map((destination) => {
              const isCurrent = destination.id === validCurrentId
              const isSelected = selected === destination.id
              return (
                <label
                  key={destination.id ?? 'root'}
                  className={`move-destination${isCurrent ? ' is-current' : ''}${
                    isSelected ? ' is-selected' : ''
                  }`}
                >
                  <input
                    ref={destination.id === firstAvailableId ? firstTargetRef : undefined}
                    type="radio"
                    name="move-destination"
                    value={destination.id ?? '__root__'}
                    checked={isSelected}
                    disabled={isCurrent}
                    onChange={() => setSelected(destination.id)}
                  />
                  <span className="move-destination-icon" aria-hidden="true">
                    {destination.id === null ? (
                      <FolderInput size={15} strokeWidth={1.9} />
                    ) : (
                      <Folder size={15} strokeWidth={1.9} />
                    )}
                  </span>
                  <span className="move-destination-label">{destination.label}</span>
                  {isCurrent && <span className="move-destination-badge">当前位置</span>}
                </label>
              )
            })}
          </div>
        </fieldset>

        <p className="move-dialog-target" aria-live="polite">
          {selectedLabel ? `将移到：${selectedLabel}` : '请选择要移入的文件夹'}
        </p>

        <div className="confirm-actions move-dialog-actions">
          <button type="button" className="confirm-cancel" onClick={onCancel}>
            取消
          </button>
          <button
            type="button"
            className="confirm-primary"
            disabled={!canConfirm}
            onClick={submit}
          >
            移动到此位置
          </button>
        </div>
      </div>
    </div>
  )
}
