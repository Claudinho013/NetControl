import { useEffect, useRef, useState } from 'react'
import { Cable, X } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/controls'
import { kinds, type MapDevice, type LinkInput } from './data'

export function ConnectionForm({
  devices,
  initial,
  editing,
  busy,
  error,
  close,
  save,
}: {
  devices: MapDevice[]
  initial: LinkInput
  editing: boolean
  busy: boolean
  error: string
  close: () => void
  save: (data: LinkInput) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [data, setData] = useState(initial)
  useEffect(() => {
    const el = dialog.current
    el?.showModal()
    return () => el?.close()
  }, [])
  function field<K extends keyof LinkInput>(key: K, value: LinkInput[K]) {
    setData((old) => ({ ...old, [key]: value }))
  }
  return (
    <dialog
      className="topo-dialog"
      aria-labelledby="connection-title"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <header>
        <Cable />
        <h2 id="connection-title">
          {editing ? 'Edit connection' : 'New connection'}
        </h2>
        <IconButton label="Close form" disabled={busy} onClick={close}>
          <X size={18} />
        </IconButton>
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save(data)
        }}
      >
        {(['source', 'target'] as const).map((side) => (
          <fieldset key={side}>
            <legend>{side === 'source' ? 'Source' : 'Destination'}</legend>
            <label>
              {' '}
              {side === 'source' ? 'Source device' : 'Destination device'}
              <select
                required
                value={data[side]}
                onChange={(e) => field(side, e.target.value)}
              >
                <option value="">Choose device</option>
                {devices.map((d) => (
                  <option
                    key={d.id}
                    value={d.id}
                    disabled={
                      d.id === data[side === 'source' ? 'target' : 'source']
                    }
                  >
                    {d.name} · {d.ip_address}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {side === 'source' ? 'Source interface' : 'Destination interface'}
              <input
                maxLength={64}
                placeholder="Optional"
                value={
                  side === 'source'
                    ? data.source_interface
                    : data.target_interface
                }
                onChange={(e) =>
                  field(
                    side === 'source' ? 'source_interface' : 'target_interface',
                    e.target.value,
                  )
                }
              />
            </label>
          </fieldset>
        ))}
        <label>
          Connection type
          <select
            value={data.kind}
            onChange={(e) => field('kind', e.target.value as LinkInput['kind'])}
          >
            {kinds.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          Description
          <input
            value={data.description}
            maxLength={200}
            onChange={(e) => field('description', e.target.value)}
            placeholder="Optional"
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <footer>
          <Button disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" className="topo-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save connection'}
          </Button>
        </footer>
      </form>
    </dialog>
  )
}
