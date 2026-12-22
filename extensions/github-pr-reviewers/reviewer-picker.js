const ReviewerPicker = (() => {
    const ID = 'gh-pr-reviewer-picker';

    function close() {
        const dialog = document.getElementById(ID);
        if (dialog) {
            dialog.close();
            dialog.remove();
        }
    }

    function open({ members, candidates, onConfirm }) {
        close();
        const dialog = document.createElement('dialog');
        dialog.id = ID;
        dialog.className = 'gh-pr-picker';
        dialog.setAttribute('aria-labelledby', `${ID}-title`);
        dialog.setAttribute('aria-describedby', `${ID}-description`);
        dialog.innerHTML =
            '<form class="gh-pr-picker__form">' +
            `<h2 id="${ID}-title" class="gh-pr-picker__title">Choisir les participants</h2>` +
            `<p id="${ID}-description" class="gh-pr-picker__description">` +
            'Choisis les personnes a inclure dans ce tirage. Seuls les membres disponibles, ' +
            'hors auteur et pas encore sur la PR, sont proposes.</p>' +
            '<div class="gh-pr-picker__list" role="group" aria-label="Personnes a inclure"></div>' +
            '<div class="gh-pr-picker__actions">' +
            '<button type="button" class="gh-pr-picker__cancel">Annuler</button>' +
            '<button type="submit" class="gh-pr-picker__submit" disabled>Tirer au hasard</button>' +
            '</div></form>';

        const list = dialog.querySelector('.gh-pr-picker__list');
        const submit = dialog.querySelector('.gh-pr-picker__submit');
        const eligible = new Set(candidates);
        const inputs = [];
        const selectedLogins = () => inputs.filter((input) => input.checked).map((input) => input.value);

        members.filter((member) => eligible.has(member.login)).forEach((member) => {
            const label = document.createElement('label');
            label.className = 'gh-pr-picker__member';
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.value = member.login;
            input.addEventListener('change', () => {
                const count = selectedLogins().length;
                submit.disabled = count === 0;
                submit.textContent = count === 0 ? 'Tirer au hasard' : `Tirer parmi ${count} personne${count > 1 ? 's' : ''}`;
            });
            inputs.push(input);
            const name = document.createElement('span');
            name.textContent = member.label === member.login ? `@${member.login}` : `${member.label} (@${member.login})`;
            label.appendChild(input);
            label.appendChild(name);
            list.appendChild(label);
        });

        dialog.querySelector('.gh-pr-picker__cancel').addEventListener('click', close);
        dialog.addEventListener('close', () => dialog.remove());
        dialog.querySelector('form').addEventListener('submit', (event) => {
            event.preventDefault();
            const logins = selectedLogins();
            if (logins.length === 0) {
                return;
            }
            close();
            onConfirm(logins);
        });
        document.body.appendChild(dialog);
        dialog.showModal();
    }

    return { open, close };
})();
