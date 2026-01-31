/**
 * Master Class
 * ----------------------------------------------
 * Global JS class - master sits in here.
 * Use this class to group shared, reusable utility methods
 * for frontend site-wide behavior (e.g. restrictions, UI controls, etc).
 * 
 * Here for YohPal forever!
 */
class Master {
    constructor() {
        // Any constructor logic applicable
        this.debounceTimer;
        this.initializeGlobalMethods(); 
        this.overlay = document.querySelector('.global-overlay');
    }

    initializeGlobalMethods() {
        this.initOverlay();
        searchSelectInitializer();
    }

    /**
     * Creates and appends a reusable overlay element to the given container.
     * If no container is provided, it defaults to document.body. 
     */
    initOverlay(container = document.body) {
        if (typeof container === 'string') {
            container = document.querySelector(container);
        }
        
        if (!container) {
            container = document.body;
        }

        let overlay = document.createElement('div');
        overlay.classList.add('global-overlay');

        __append_html(
            `<div class="loading-message text-center">
                <div class="spinner-border text-danger mb-2" role="status">
                    <span class="visually-hidden">Loading...</span>
                </div>
                <div>Loading...</div>
            </div>`, 
            overlay
        );

        container.appendChild(overlay);
        this.hideOverlay();
    }

    /**
     * Displays the global overlay by adding the 'active' class.
     * Useful for blocking UI and showing a loading state.
     */
    showOverlay() { 
        if (this.overlay) {
            this.overlay.classList.add('active');
        }
    }

    /**
     * Hides the global overlay by removing the 'active' class.
     */
    hideOverlay() { 
        if (this.overlay) {
            this.overlay.classList.remove('active'); 
        }
    }

    /**
     * Parses and handles modal actions triggered from DataTables UI elements.
     * 
     * Typically used when clicking a button/link inside a DataTable row to open a modal
     * (e.g. edit, view, or delete). Supports invoking an action (e.g. AJAX call), then 
     * optionally runs one or more callbacks after the action is completed.
     *
     * @param {Event} event - The event triggered from a DataTable element (e.g. button click).
     * @param {string} action - The URL or route to fetch or post data to (usually tied to the modal's content).
     * @param {string} [method='GET'] - HTTP method to use when performing the action (e.g., 'GET', 'POST').
     * @param {Function[]|undefined} [callbackFuncs=undefined] - Optional array of callback functions to run after action completes.
     * @param {string} [attribute='.target-modal'] - Selector for the modal element to show (default: '.target-modal').
     * @param {Object} [stepperOptions={}] - Stepper Options to append to the stepper global class...
     */
    assistiveModalActionParser(event, action, method='GET', callbackFuncs = undefined, attribute='target-modal', stepperOptions={}) {
        this.showOverlay();
        setTimeout(() => {
            $.ajax({
                type: `${method}`,
                url: `${action}`,
                dataType: 'html', 
                headers: {
                    'X-Requested-With': 'XMLHttpRequest'
                },
                success: function (response) { 
                    enableElement(event.target);
                    toggleButtonContent(event.target, '', true);
                    
                    (new Master()).hideOverlay();
                    
                    if (!response) {
                        toast('error', 5000, lang.undefined_error);
                        return;
                    }
                    
                    if (response.status && response.status == 'error') {
                        toast(response.status, 5000, response.message);
                        return;
                    }
    
                    let target_modal = event.target.getAttribute(attribute);

                    if (!target_modal?.length) {
                        toast('error', 5000, lang.undefined_error);
                        return;
                    }
    
                    let modal = document.querySelector(`${target_modal}`);
                    
                    if (!response) {
                        toast('error', 5000, lang.undefined_error);
                        return;
                    }
    
                    __append_html(response, modal);
                    __show_modal(target_modal); 
    
                    setTimeout(() => { 
                        if (callbackFuncs !== undefined) { 
                            if (Array.isArray(callbackFuncs)) {
                                callbackFuncs.forEach(item => { 
                                    if (typeof item === 'object' && item.callback) {
                                        item.callback(...(item.params?.length ? item.params : []));
                                    } 
                                });
                            }
                        }
                    }, 1000); // Avoid Race conditions 

                    (new DynamicStepper(stepperOptions)).init(); 
                    
                    // Remove every modal child to return the initial state of the 
                    // modal div container...
                    modal.addEventListener('hide.bs.modal', () => {  
                        Array.from(modal.children).forEach(child => { 
                            child.remove(); 
                        });
                    });
                },
                error: (error) => {
                    console.log(error);
                    (new Master()).hideOverlay();
                    event.target.disabled = false;
                    toast('error', 5000, error.message || lang.undefined_error);
                }
            });
        }, 1000);
    }
    
}