// A small reusable modal window. Each model system (atmosphere now; tectonics, water, ...
// later) builds its own control window on top of this.
//
//   const m = new Modal({ title: 'Atmosphere', className: 'atmosphere-modal' }); // className is optional
//   m.body.appendChild(...);   // fill in the content
//   m.open();  m.close();  m.toggle();
//
// Modals are sized for the 1600x900 game area: roughly 16:9 (1440x810), with the body scrolling
// inside the window when the content is taller. See the modal rules in css/style.css.
//
// The simulation keeps running while a modal is open so readouts stay live. Clicking the dim
// backdrop, the close button, or pressing Escape closes it.

class Modal {
  constructor({ title, className = '' }) {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'modal-backdrop hidden';

    this.dialog = document.createElement('div');
    this.dialog.className = ('modal ' + className).trim();
    this.dialog.setAttribute('role', 'dialog');
    this.dialog.setAttribute('aria-label', title);

    const header = document.createElement('div');
    header.className = 'modal-header';
    const h2 = document.createElement('h2');
    h2.textContent = title;
    this.closeButton = document.createElement('button');
    this.closeButton.className = 'modal-close';
    this.closeButton.textContent = '×'; // multiplication sign, reads as an X
    this.closeButton.setAttribute('aria-label', 'Close');
    header.append(h2, this.closeButton);

    this.body = document.createElement('div');
    this.body.className = 'modal-body';

    this.dialog.append(header, this.body);
    this.backdrop.appendChild(this.dialog);
    document.getElementById('window').appendChild(this.backdrop);

    this.closeButton.addEventListener('click', () => this.close());
    this.backdrop.addEventListener('pointerdown', (e) => { if (e.target === this.backdrop) this.close(); });

    this.onOpen = null; // optional callbacks
    this.onClose = null;
  }

  get isOpen() { return !this.backdrop.classList.contains('hidden'); }

  open() {
    if (this.isOpen) return;
    this.backdrop.classList.remove('hidden');
    if (this.onOpen) this.onOpen();
  }

  close() {
    if (!this.isOpen) return;
    this.backdrop.classList.add('hidden');
    if (this.onClose) this.onClose();
  }

  toggle() { this.isOpen ? this.close() : this.open(); }
}
