"use client";

import { useState, type FormEvent } from "react";
import TaskFormFields, { type TaskFormValues } from "./task-form-fields";

export default function TaskEditorDialog({
  initialValues,
  onClose,
  onSave,
}: {
  initialValues: TaskFormValues;
  onClose: () => void;
  onSave: (values: TaskFormValues) => Promise<void>;
}) {
  const [values, setValues] = useState(initialValues);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function changeField(field: keyof TaskFormValues, value: string) {
    setValues((current) => {
      if (field === "priority") {
        return { ...current, priority: value as TaskFormValues["priority"] };
      }
      if (field === "dueDate") {
        return {
          ...current,
          dueDate: value,
          dueTime: value ? current.dueTime : "",
        };
      }
      return { ...current, [field]: value };
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSave(values);
      onClose();
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Could not save this task.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-foreground/30 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-editor-title"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-border bg-surface p-5 shadow-lg sm:p-6"
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 id="task-editor-title" className="text-lg font-semibold">
            Edit task
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close task editor"
            className="px-2 py-1 text-sm text-secondary hover:text-foreground disabled:opacity-50"
          >
            Close
          </button>
        </div>
        {error && (
          <p role="alert" className="mb-4 text-sm text-danger">
            {error}
          </p>
        )}
        <form onSubmit={submit} className="space-y-4">
          <TaskFormFields
            values={values}
            onChange={changeField}
            idPrefix="edit-task"
            disabled={saving}
            autoFocusTitle
          />
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-3 py-2 text-sm text-secondary hover:text-foreground disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-brand-azure px-4 py-2 text-sm font-semibold text-white hover:bg-brand-blue disabled:cursor-wait disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
