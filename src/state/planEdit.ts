import { create } from 'zustand'
import type { LayoutDoc } from '@/lib/plan/layout.ts'
import type { Notice, OpResult } from '@/lib/plan/ops.ts'
import type { Design } from '@/lib/engine/types.ts'
import { useStudio, type PlanOpOutcome, type Result } from '@/state/studio.ts'
import { noteChange } from '@/state/projects.ts'

/* Undo / redo and the last outcome for the plan editor. The edits themselves live in the studio store. */

export type Feedback = { kind: 'ok' | 'error'; text: string; notes: Notice[] } | null

type Operation = (layout: LayoutDoc, plan: Design) => OpResult
type PlanEditState = {
  review: boolean
  proposal: { before: Result; after: Result; apply: () => PlanOpOutcome; message: string; suffix: string; autoReplan: boolean } | null
  setReview: (on: boolean) => void
  applyProposal: () => void
  discardProposal: () => void
  past: (LayoutDoc | null)[]
  future: (LayoutDoc | null)[]
  /** after an edit, bring only the rooms beside the space it freed back into use */
  autoReplan: boolean
  feedback: Feedback
  setAutoReplan: (on: boolean) => void
  run: (run: Operation) => boolean
  /** a resize in `steps` steps of 0.1 m: when the whole change breaks a rule, the largest part of it that keeps the plan valid is applied */
  fit: (make: (step: number) => (layout: LayoutDoc, plan: Design) => OpResult, steps: number) => boolean
  undo: () => void
  redo: () => void
  resetToGenerated: () => void
  clearFeedback: () => void
  forget: () => void
}

export const usePlanEdit = create<PlanEditState>((set, get) => {
  const record = (out: PlanOpOutcome, suffix = '') => {
    if (!out.ok) {
      set({ proposal: null, feedback: { kind: 'error', text: out.reason, notes: [] } })
      return false
    }
    const settings = get()
    if (out.apply && out.preview && settings.review) {
      const before = useStudio.getState().result
      if (before) {
        set({ proposal: { before, after: out.preview, apply: out.apply, message: out.message + suffix, suffix, autoReplan: settings.autoReplan }, feedback: null })
        return true
      }
    }
    if (out.apply) return record(out.apply(), suffix)
    noteChange(out.message)
    set(s => ({ proposal: null, past: [...s.past, out.before].slice(-50), future: [], feedback: { kind: 'ok', text: out.message + suffix, notes: out.notes } }))
    return true
  }
  return {
    review: false,
    proposal: null,
    setReview: review => set({ review, proposal: null }),
    discardProposal: () => set({ proposal: null }),
    applyProposal: () => {
      const proposal = get().proposal
      if (!proposal) return
      set({ proposal: null })
      if (proposal.before !== useStudio.getState().result || proposal.autoReplan !== get().autoReplan) {
        set({ feedback: { kind: 'error', text: 'The project changed. Preview the edit again.', notes: [] } })
        return
      }
      record(proposal.apply(), proposal.suffix)
    },
    past: [],
    future: [],
    autoReplan: true,
    feedback: null,
    setAutoReplan: (on) => set({ autoReplan: on }),
    clearFeedback: () => set({ feedback: null }),
    forget: () => set({ past: [], future: [], feedback: null, proposal: null }),

    run: operation => record(useStudio.getState().applyPlanOp(operation, { autoReplan: get().autoReplan, dry: get().review })),

    fit: (make, steps) => {
      const n = Math.max(1, Math.round(steps))
      const preview = (step: number) => useStudio.getState().applyPlanOp(make(step), { autoReplan: get().autoReplan, dry: true })
      const full = preview(n)
      if (full.ok || n === 1) return record(full)
      // Try smaller edits in descending order, preserving the biggest valid result.
      for (let k = n - 1, tries = 0; k >= 1 && tries < 30; k--, tries++) {
        const smaller = preview(k)
        if (smaller.ok) return record(smaller, ` That is as far as the plan stays valid (${(k / 10).toFixed(1)} of ${(n / 10).toFixed(1)} m): ${full.reason}`)
      }
      return record(full)
    },

    undo: () => {
      const { past } = get()
      if (!past.length) return
      const current = useStudio.getState().layout
      const prev = past[past.length - 1]
      const out = useStudio.getState().setLayout(prev)
      if (!out.ok) { set({ feedback: { kind: 'error', text: out.reason, notes: [] } }); return }
      noteChange('Undid a plan edit')
      set((s) => ({ proposal: null, past: s.past.slice(0, -1), future: [current, ...s.future], feedback: { kind: 'ok', text: 'Undone.', notes: [] } }))
    },

    redo: () => {
      const { future } = get()
      if (!future.length) return
      const current = useStudio.getState().layout
      const next = future[0]
      const out = useStudio.getState().setLayout(next)
      if (!out.ok) { set({ feedback: { kind: 'error', text: out.reason, notes: [] } }); return }
      noteChange('Redid a plan edit')
      set((s) => ({ proposal: null, past: [...s.past, current], future: s.future.slice(1), feedback: { kind: 'ok', text: 'Redone.', notes: [] } }))
    },

    resetToGenerated: () => {
      const current = useStudio.getState().layout
      if (!current) return
      const out = useStudio.getState().setLayout(null)
      if (!out.ok) { set({ feedback: { kind: 'error', text: out.reason, notes: [] } }); return }
      noteChange('Reset to the generated plan')
      set((s) => ({ proposal: null, past: [...s.past, current].slice(-50), future: [], feedback: { kind: 'ok', text: 'Back to the plan as it was generated.', notes: [] } }))
    },
  }
})
