"use client";

export type TaskFormValues = {
  title: string;
  description: string;
  priority: "low" | "medium" | "high";
  dueDate: string;
  dueTime: string;
};

const fieldClassName =
  "mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none transition focus:border-brand-azure focus:ring-2 focus:ring-brand-azure/20 disabled:opacity-60";

export default function TaskFormFields({
  values,
  onChange,
  idPrefix,
  disabled = false,
  autoFocusTitle = false,
}: {
  values: TaskFormValues;
  onChange: (field: keyof TaskFormValues, value: string) => void;
  idPrefix: string;
  disabled?: boolean;
  autoFocusTitle?: boolean;
}) {
  return (
    <>
      <label className="block text-sm font-medium" htmlFor={`${idPrefix}-title`}>
        Title
        <input
          id={`${idPrefix}-title`}
          value={values.title}
          onChange={(event) => onChange("title", event.target.value)}
          className={fieldClassName}
          maxLength={200}
          required
          disabled={disabled}
          autoFocus={autoFocusTitle}
        />
      </label>
      <label
        className="block text-sm font-medium"
        htmlFor={`${idPrefix}-description`}
      >
        Description <span className="font-normal text-muted">(optional)</span>
        <textarea
          id={`${idPrefix}-description`}
          value={values.description}
          onChange={(event) => onChange("description", event.target.value)}
          className={`${fieldClassName} min-h-20 resize-y`}
          maxLength={2000}
          disabled={disabled}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label
          className="block text-sm font-medium"
          htmlFor={`${idPrefix}-priority`}
        >
          Priority
          <select
            id={`${idPrefix}-priority`}
            value={values.priority}
            onChange={(event) => onChange("priority", event.target.value)}
            className={fieldClassName}
            disabled={disabled}
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </label>
        <label
          className="block text-sm font-medium"
          htmlFor={`${idPrefix}-due-date`}
        >
          Due date <span className="font-normal text-muted">(optional)</span>
          <input
            id={`${idPrefix}-due-date`}
            type="date"
            value={values.dueDate}
            onChange={(event) => onChange("dueDate", event.target.value)}
            className={fieldClassName}
            disabled={disabled}
          />
        </label>
        <label
          className="block text-sm font-medium"
          htmlFor={`${idPrefix}-due-time`}
        >
          Due time <span className="font-normal text-muted">(optional)</span>
          <input
            id={`${idPrefix}-due-time`}
            type="time"
            value={values.dueTime}
            onChange={(event) => onChange("dueTime", event.target.value)}
            className={fieldClassName}
            disabled={disabled || !values.dueDate}
          />
        </label>
      </div>
    </>
  );
}
