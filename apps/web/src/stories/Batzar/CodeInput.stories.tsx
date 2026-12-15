import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { CodeInput } from "@/components/batzar/code-input";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";

function CodeInputPreview() {
  const [code, setCode] = useState("482910");
  const invalid = code.length > 0 && code.length < 6;

  return (
    <div className="max-w-xs space-y-4">
      <Field>
        <FieldLabel htmlFor="story-code">Verification code</FieldLabel>
        <CodeInput
          id="story-code"
          value={code}
          aria-invalid={invalid || undefined}
          onChange={(event) => setCode(event.currentTarget.value)}
        />
        <FieldDescription>Enter the 6-digit code shown by your terminal or email.</FieldDescription>
        {invalid && <FieldError>Enter all 6 digits.</FieldError>}
      </Field>
    </div>
  );
}

const meta = {
  title: "Batzar/CodeInput",
  component: CodeInputPreview,
} satisfies Meta<typeof CodeInputPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
