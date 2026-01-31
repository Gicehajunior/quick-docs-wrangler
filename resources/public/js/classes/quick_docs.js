class QuickDocs extends Master {
    constructor() {
        super();

        this.quickGenerateSubmitReqBtns = document.querySelectorAll('.generate-docs-submit-req-btn');
    }

    initializeQuickDocs() {
        this.quickRequestGenerate();
    }

    quickRequestGenerate() {
        const btns = this.quickGenerateSubmitReqBtns;

        btns.forEach(btn => {
            if (!btn) return;
            btn = cloneNodeElement(btn); // counter race conditions & multiple requests.
            btn.addEventListener('click', async (event) => {
                event.preventDefault();
                disableElement(btn); 
                toggleButtonContent(btn);
                this.showOverlay();
    
                let form = resolveClosestForm(btn);   
                if (!form) {
                    enableElement(btn);
                    toggleButtonContent(btn);
                    toast('error', 3000, lang.generic_error);
                    return;
                } 
                
                let data = new FormData(form); 
                let action = formRouteParser(form);  
    
                await fetch(action, {
                    method: form.method || 'POST',
                    headers: { 
                        'Content-Type': 'application/json',
                        'X-Requested-With': 'XMLHttpRequest'
                    },
                    body: jsonifyFormData(data)
                })
                .then(async res => {
                    let response; 
                    try {
                        response = await res.json();
                    } catch (e) {
                        throw new Error(lang.error.invalid_json_exception);
                    }
    
                    enableElement(btn);
                    this.hideOverlay();  
                    toggleButtonContent(btn, '', true);
    
                    if (response && response.status === 'success') { 
                        resetFormAndCloseModal(form);
                        toast(response.status, 5000, response.message || lang.error.undefined_error);  
                        setTimeout(() => {
                            if(response.route) route(response.route)
                        }, 2000);
                        return;
                    }
    
                    if (response && response.status === 'error') {
                        toast(response.status, 5000, response.message || lang.error.undefined_error);
                        return;
                    }
    
                    toast('error', 5000, lang.error.undefined_error);
                })
                .catch(error => {
                    enableElement(btn);  
                    this.hideOverlay();
                    toggleButtonContent(btn, '', true);
                    console.error(error.message || error);
                    toast('error', 5000, error.message || 'Server error, Please try again or contact the administrator!');
                });
            }); 
        });
    }
}

document.addEventListener('DOMContentLoaded', async() => {
    const instance = new QuickDocs();
    instance.initializeQuickDocs();
});