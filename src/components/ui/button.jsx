function Button({ className, variant = 'default', size = 'default', disabled, children, ...props }) {
  return (
    <button
      data-slot="button"
      data-variant={variant}
      data-size={size}
      disabled={disabled}
      className={className}
      {...props}
    >
      {children}
    </button>
  )
}

export { Button }
