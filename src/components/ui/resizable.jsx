import { PanelGroup, Panel, PanelResizeHandle } from 'react-resizable-panels'

function ResizablePanelGroup({ className = '', ...props }) {
  return (
    <PanelGroup
      className={`flex h-full w-full ${className}`}
      {...props}
    />
  )
}

function ResizablePanel({ ...props }) {
  return <Panel {...props} />
}

function ResizableHandle({ className = '', ...props }) {
  return (
    <PanelResizeHandle
      className={`relative flex w-px items-center justify-center bg-border ${className}`}
      {...props}
    />
  )
}

export { ResizableHandle, ResizablePanel, ResizablePanelGroup }
