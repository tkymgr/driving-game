export function element<T extends Element = HTMLElement>(selector: string, root: ParentNode = document) {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error('Missing UI element: ' + selector);
  return node;
}

export function radioGroup<T extends number>(
  name: string,
  options: readonly { label: string; value: T; detail: string }[],
  initial: T,
  change: (value: T) => void,
) {
  const group = element('#' + name);
  const inputs = options.map(({ label, value, detail }) => {
    const choice = document.createElement('label');
    choice.className = 'speed-choice';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.value = String(value);
    input.checked = value === initial;
    input.onchange = () => change(value);
    const caption = document.createElement('span');
    caption.textContent = label;
    const small = document.createElement('small');
    small.textContent = detail;
    caption.append(small);
    choice.append(input, caption);
    group.append(choice);
    return input;
  });
  return (value: T) => {
    for (const input of inputs) input.checked = input.value === String(value);
  };
}
