// Open the shadow orchestrator message dialogs in the terminal UI.
import { Shadow } from "./rpc.js"

const MANUAL_COMMANDS = [
  {
    id: "shadow-orchestrator.register-manual",
    title: "Register shadow orchestrator with a message",
    slash: { name: "shadow-register-manual" },
    method: "registerManual",
    dialog: "Register the shadow orchestrator",
    placeholder: "Initial message for the shadow orchestrator",
  },
  {
    id: "shadow-orchestrator.wake-manual",
    title: "Wake the shadow orchestrator with a message",
    slash: { name: "shadow-wake-manual" },
    method: "wakeManual",
    dialog: "Wake the shadow orchestrator",
    placeholder: "Wake message for the shadow orchestrator",
  },
]

// The session the terminal shows, if any.
function shownSession(context) {
  const route = context.ui.router.current()
  return route?.type === "session" ? route.sessionID : undefined
}

// Read the message from a dialog and call the matching server method.
async function runManual(context, definition) {
  const sessionID = shownSession(context)
  const text = await context.ui.dialog.prompt({
    title: definition.dialog,
    placeholder: definition.placeholder,
  })
  if (!text || !text.trim()) {
    context.ui.toast.show({ message: "No message entered. The command was cancelled." })
    return
  }
  // Send the call to the location of the session it is about. The terminal's own location may have
  // no loaded server plugins yet, and a call there fails as unavailable.
  const directory =
    (sessionID && context.data.session.get(sessionID)?.location?.directory) || context.location.directory
  const request = { directory, text }
  if (sessionID) request.sessionID = sessionID
  if (definition.method === "registerManual") {
    const selected = context.ui.model.current()
    const id = selected?.modelID ?? selected?.id
    if (selected && id) {
      request.model = { providerID: selected.providerID, id }
      if (selected.variant) request.model.variant = selected.variant
    }
  }
  try {
    const result = await context.client.rpc(Shadow)[definition.method](request, { location: { directory } })
    context.ui.toast.show({ message: result.message })
    if (result.sessionID) context.ui.router.navigate({ type: "session", sessionID: result.sessionID })
  } catch (error) {
    context.ui.toast.show({ message: `The shadow orchestrator command failed: ${error?.message ?? error}` })
  }
}

export default {
  id: "shadow-orchestrator.tui",
  setup(context) {
    if (typeof context?.keymap?.layer !== "function" || typeof context?.ui?.dialog?.prompt !== "function") return
    context.keymap.layer(() => ({
      mode: "global",
      commands: MANUAL_COMMANDS.map((definition) => ({
        id: definition.id,
        title: definition.title,
        slash: definition.slash,
        run: () => runManual(context, definition),
      })),
    }))
    const stop = context.client.rpc(Shadow).events.on("started", (event) => {
      const sessionID = event?.data?.sessionID
      if (!sessionID) return
      const route = context.ui.router.current()
      const current = route?.type === "session" ? context.data.session.get(route.sessionID) : undefined
      const directory = current?.location?.directory ?? context.location.directory
      if (event.location?.directory && event.location.directory !== directory) return
      context.ui.router.navigate({ type: "session", sessionID })
    })
    // Only the terminal showing the session that ran the command shows its result.
    const notices = context.client.rpc(Shadow).events.on("notice", (event) => {
      const { sessionID, message } = event?.data ?? {}
      if (sessionID && message && shownSession(context) === sessionID) context.ui.toast.show({ message })
    })
    return () => {
      stop()
      notices()
    }
  },
}
