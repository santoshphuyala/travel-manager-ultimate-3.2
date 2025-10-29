/**
 * EXPENSE SPLITTER PRO v3.2
 * Ultimate Edition - Modular JavaScript
 * Author: Santosh
 */

'use strict';

// ========== GLOBAL STATE ==========
let appData = {
    pin: null,
    friends: [],
    trips: [],
    currentTripId: null,
    currencies: { NRS: 1, USD: 133, EUR: 147, INR: 1.60, GBP: 168 },
    defaultCurrency: 'NRS'
};

let editingExpenseIndex = -1;
let editingItineraryIndex = -1;
let editingTripId = null;
let selectedExpenses = new Set();
let currentReportAction = null;
let selectedReportCurrency = null;

// ========== UTILITY FUNCTIONS ==========
function generateId() {
    return Date.now().toString() + Math.random().toString(36).substr(2, 9);
}

function safeNumber(val, def = 0) {
    const num = parseFloat(val);
    return isNaN(num) || !isFinite(num) ? def : num;
}

function safeString(val, def = '') {
    return val != null ? String(val).trim() : def;
}

function formatDate(dateStr) {
    if (!dateStr) return 'No date';
    try {
        return new Date(dateStr).toLocaleDateString('en-US', { 
            month: 'short', 
            day: 'numeric', 
            year: 'numeric' 
        });
    } catch {
        return 'Invalid date';
    }
}

function formatCurrency(amount, currency = appData.defaultCurrency) {
    return `${currency} ${safeNumber(amount).toFixed(2)}`;
}

function convertCurrency(amount, fromCurrency, toCurrency) {
    if (fromCurrency === toCurrency) return safeNumber(amount);
    const fromRate = safeNumber(appData.currencies[fromCurrency], 1);
    const toRate = safeNumber(appData.currencies[toCurrency], 1);
    return (safeNumber(amount) * fromRate) / toRate;
}

function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const icons = {
        success: '✅',
        danger: '❌',
        warning: '⚠️',
        info: 'ℹ️'
    };
    
    const toast = document.createElement('div');
    toast.className = `alert alert-${type} custom-toast alert-dismissible fade show`;
    toast.innerHTML = `
        <strong>${icons[type] || 'ℹ️'}</strong> ${message}
        <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
    `;
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 5000);
}

// ========== STORAGE FUNCTIONS ==========
function saveData() {
    try {
        localStorage.setItem('expenseSplitterData', JSON.stringify(appData));
    } catch (e) {
        console.error('Save error:', e);
        showToast('Error saving data!', 'danger');
    }
}

function loadData() {
    try {
        const stored = localStorage.getItem('expenseSplitterData');
        if (stored) {
            const parsed = JSON.parse(stored);
            appData = { ...appData, ...parsed };
            
            if (!Array.isArray(appData.friends)) appData.friends = [];
            if (!Array.isArray(appData.trips)) appData.trips = [];
            
            if (!appData.trips.find(t => t.id === appData.currentTripId)) {
                appData.currentTripId = appData.trips.length > 0 ? appData.trips[0].id : null;
            }
        }
    } catch (e) {
        console.error('Load error:', e);
        showToast('Error loading data!', 'warning');
    }
}

// ========== TRIP HELPERS ==========
function getCurrentTrip() {
    const trip = appData.trips.find(t => t.id === appData.currentTripId);
    if (!trip) {
        return { 
            id: null, 
            name: '', 
            start: '', 
            end: '', 
            friendIds: [], 
            expenses: [], 
            itinerary: [] 
        };
    }
    
    if (!Array.isArray(trip.friendIds)) trip.friendIds = [];
    if (!Array.isArray(trip.expenses)) trip.expenses = [];
    if (!Array.isArray(trip.itinerary)) trip.itinerary = [];
    
    return trip;
}

function getTripFriends(trip) {
    return appData.friends.filter(f => trip.friendIds.includes(f.id));
}

// ========== UI UPDATE FUNCTIONS (DECLARATIONS FIRST) ==========
function updateTripSwitcher() {
    const select = document.getElementById('trip-switcher');
    select.innerHTML = '<option value="">Select Trip...</option>';
    
    appData.trips.forEach(trip => {
        const option = document.createElement('option');
        option.value = trip.id;
        option.textContent = trip.name;
        if (trip.id === appData.currentTripId) option.selected = true;
        select.appendChild(option);
    });
}

function updateTripHeader() {
    const trip = getCurrentTrip();
    const display = document.getElementById('trip-dates-display');
    
    if (!trip.id) {
        display.textContent = 'Create or select a trip to begin';
    } else if (trip.start && trip.end) {
        display.textContent = `📅 ${formatDate(trip.start)} → ${formatDate(trip.end)}`;
    } else {
        display.textContent = '📅 Dates not set';
    }
}

function updateSummaryCards() {
    const trip = getCurrentTrip();
    const friends = getTripFriends(trip);
    let totalInDefault = 0;
    
    if (trip.expenses) {
        trip.expenses.forEach(exp => {
            totalInDefault += convertCurrency(exp.amount, exp.currency, appData.defaultCurrency);
        });
    }

    const avgPerPerson = friends.length > 0 ? totalInDefault / friends.length : 0;

    document.getElementById('total-expenses').textContent = formatCurrency(totalInDefault);
    document.getElementById('expense-count').textContent = trip.expenses.length;
    document.getElementById('friend-count').textContent = friends.length;
    document.getElementById('avg-per-person').textContent = formatCurrency(avgPerPerson);
}

function updateExpensesList() {
    const trip = getCurrentTrip();
    const list = document.getElementById('expenses-list');
    list.innerHTML = '';

    const badge = document.getElementById('selected-count-badge');
    const deleteBtn = document.getElementById('delete-selected-btn');

    if (!trip.id) {
        list.innerHTML = '<li class="list-group-item text-center text-muted">Create or select a trip first</li>';
        badge.style.display = 'none';
        deleteBtn.style.display = 'none';
        return;
    }

    if (!trip.expenses || trip.expenses.length === 0) {
        list.innerHTML = '<div class="empty-state py-4"><div class="empty-state-icon">💸</div><p>No expenses yet</p></div>';
        badge.style.display = 'none';
        deleteBtn.style.display = 'none';
        return;
    }

    trip.expenses.forEach((exp, i) => {
        const sharedWith = Object.keys(exp.sharedAmounts || {});
        const li = document.createElement('li');
        li.className = 'list-group-item expense-item';
        li.innerHTML = `
            <div class="d-flex align-items-start gap-3">
                <input type="checkbox" class="form-check-input mt-1 expense-checkbox" data-index="${i}" ${selectedExpenses.has(i) ? 'checked' : ''}>
                <div class="flex-grow-1">
                    <h6 class="mb-2">${exp.desc}</h6>
                    <div class="mb-2">
                        <span class="badge bg-success me-1">${formatCurrency(exp.amount, exp.currency)}</span>
                        <span class="badge bg-info me-1">📅 ${formatDate(exp.date)}</span>
                        <span class="badge bg-primary">💳 ${exp.paidBy}</span>
                    </div>
                    <small class="text-muted">Shared by: ${sharedWith.join(', ')}</small>
                </div>
                <div class="btn-group-vertical btn-group-sm">
                    <button class="btn btn-warning edit-expense" data-index="${i}">✏️</button>
                    <button class="btn btn-danger delete-expense" data-index="${i}">🗑️</button>
                </div>
            </div>
        `;
        list.appendChild(li);
    });

    if (selectedExpenses.size > 0) {
        badge.textContent = `${selectedExpenses.size} selected`;
        badge.style.display = 'inline-block';
        deleteBtn.style.display = 'inline-block';
    } else {
        badge.style.display = 'none';
        deleteBtn.style.display = 'none';
    }

    attachExpenseListeners();
}

function updateItineraryList() {
    const trip = getCurrentTrip();
    const list = document.getElementById('itinerary-list');
    list.innerHTML = '';

    if (!trip.id) {
        list.innerHTML = '<div class="empty-state"><p class="text-muted">Create or select a trip first</p></div>';
        updateItinerarySummary(trip);
        return;
    }

    if (!trip.itinerary || trip.itinerary.length === 0) {
        list.innerHTML = '<div class="empty-state py-4"><div class="empty-state-icon">🗺️</div><p>No itinerary items yet</p></div>';
        updateItinerarySummary(trip);
        return;
    }

    const sorted = [...trip.itinerary].sort((a, b) => new Date(a.date) - new Date(b.date));
    const iconMap = { hotel: '🏨', transport: '🚗', activity: '🎯', other: '📌' };

    sorted.forEach((item, i) => {
        const actualIndex = trip.itinerary.indexOf(item);
        const div = document.createElement('div');
        div.className = `itinerary-item ${item.type}`;
        div.innerHTML = `
            <div class="d-flex justify-content-between align-items-start">
                <div class="flex-grow-1">
                    <h5>${iconMap[item.type]} ${item.title}</h5>
                    <p class="text-muted mb-2">📅 ${formatDate(item.date)}</p>
                    ${item.description ? `<p class="mb-2">${item.description}</p>` : ''}
                    <div class="mb-2">
                        ${item.cost ? `<span class="badge bg-success me-1">${formatCurrency(item.cost, item.currency)}</span>` : ''}
                        ${item.reference ? `<span class="badge bg-info me-1">Ref: ${item.reference}</span>` : ''}
                    </div>
                    ${item.notes ? `<small class="text-muted">📝 ${item.notes}</small>` : ''}
                </div>
                <div class="btn-group-vertical btn-group-sm">
                    <button class="btn btn-warning edit-itinerary" data-index="${actualIndex}">✏️</button>
                    <button class="btn btn-danger delete-itinerary" data-index="${actualIndex}">🗑️</button>
                </div>
            </div>
        `;
        list.appendChild(div);
    });

    attachItineraryListeners();
    updateItinerarySummary(trip);
}

function updateItinerarySummary(trip) {
    let hotelCount = 0, transportCount = 0, activityCount = 0, totalCost = 0;

    if (trip.itinerary) {
        trip.itinerary.forEach(item => {
            if (item.type === 'hotel') hotelCount++;
            if (item.type === 'transport') transportCount++;
            if (item.type === 'activity') activityCount++;
            if (item.cost) {
                totalCost += convertCurrency(item.cost, item.currency, appData.defaultCurrency);
            }
        });
    }

    document.getElementById('hotel-count').textContent = hotelCount;
    document.getElementById('transport-count').textContent = transportCount;
    document.getElementById('activity-count').textContent = activityCount;
    document.getElementById('itinerary-total-cost').textContent = formatCurrency(totalCost);
}

function updateTripsList() {
    const list = document.getElementById('trips-list');
    list.innerHTML = '';

    if (appData.trips.length === 0) {
        list.innerHTML = '<div class="empty-state"><div class="empty-state-icon">✈️</div><h5>No trips yet</h5></div>';
        return;
    }

    appData.trips.forEach(trip => {
        const friends = getTripFriends(trip);
        const card = document.createElement('div');
        card.className = 'card';
        card.innerHTML = `
            <div class="card-body">
                <div class="d-flex justify-content-between align-items-start">
                    <div class="flex-grow-1">
                        <h5 class="mb-2">${trip.name}</h5>
                        <p class="text-muted mb-2">
                            ${trip.start && trip.end ? `📅 ${formatDate(trip.start)} → ${formatDate(trip.end)}` : '📅 Dates not set'}
                        </p>
                        <div class="mb-2">
                            <span class="badge bg-info me-2">${friends.length} friends</span>
                            <span class="badge bg-success me-2">${trip.expenses.length} expenses</span>
                            <span class="badge bg-warning">${trip.itinerary.length} itinerary</span>
                        </div>
                        <div>${friends.map(f => `<span class="badge bg-secondary me-1">${f.name}</span>`).join('')}</div>
                    </div>
                    <div class="btn-group-vertical btn-group-sm">
                        <button class="btn btn-primary select-trip" data-id="${trip.id}">Select</button>
                        <button class="btn btn-warning edit-trip" data-id="${trip.id}">Edit</button>
                        <button class="btn btn-danger delete-trip" data-id="${trip.id}">Delete</button>
                    </div>
                </div>
            </div>
        `;
        list.appendChild(card);
    });

    attachTripListeners();
}

function updateFriendsList() {
    const list = document.getElementById('friends-list');
    list.innerHTML = '';

    if (appData.friends.length === 0) {
        list.innerHTML = '<div class="empty-state py-3"><div class="empty-state-icon">👥</div><p class="text-muted">No friends added yet</p></div>';
        return;
    }

    appData.friends.forEach(friend => {
        const div = document.createElement('div');
        div.className = 'friend-tag';
        div.innerHTML = `${friend.name} <span class="remove" data-id="${friend.id}">×</span>`;
        list.appendChild(div);
    });

    attachFriendListeners();
}

function updateCurrencySettings() {
    const select = document.getElementById('default-currency');
    select.innerHTML = '';
    
    Object.keys(appData.currencies).forEach(code => {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = code;
        if (code === appData.defaultCurrency) opt.selected = true;
        select.appendChild(opt);
    });

    const list = document.getElementById('currency-list');
    list.innerHTML = '';
    
    Object.entries(appData.currencies).forEach(([code, rate]) => {
        const div = document.createElement('div');
        div.className = 'mb-2 p-3 border rounded d-flex justify-content-between align-items-center';
        div.innerHTML = `
            <div>
                <span class="currency-badge">${code}</span>
                <span class="ms-2">1 ${code} = ${rate.toFixed(4)} ${appData.defaultCurrency}</span>
            </div>
            <div class="btn-group btn-group-sm">
                <button class="btn btn-outline-warning edit-currency" data-code="${code}">Edit</button>
                <button class="btn btn-outline-danger delete-currency" data-code="${code}">Delete</button>
            </div>
        `;
        list.appendChild(div);
    });

    attachCurrencyListeners();
}

// MASTER UPDATE FUNCTION
function updateUI() {
    updateTripSwitcher();
    updateTripHeader();
    updateSummaryCards();
    updateExpensesList();
    updateItineraryList();
    updateTripsList();
    updateFriendsList();
    updateCurrencySettings();
}

// Continue in next file...

// ========== EVENT LISTENER ATTACHMENTS ==========
function attachExpenseListeners() {
    document.querySelectorAll('.expense-checkbox').forEach(cb => {
        cb.onchange = (e) => {
            const index = parseInt(e.target.dataset.index);
            if (e.target.checked) {
                selectedExpenses.add(index);
            } else {
                selectedExpenses.delete(index);
            }
            updateExpensesList();
        };
    });

    document.querySelectorAll('.edit-expense').forEach(btn => {
        btn.onclick = () => {
            editingExpenseIndex = parseInt(btn.dataset.index);
            const trip = getCurrentTrip();
            openExpenseModal(trip.expenses[editingExpenseIndex]);
        };
    });

    document.querySelectorAll('.delete-expense').forEach(btn => {
        btn.onclick = () => {
            if (confirm('Delete this expense?')) {
                const trip = getCurrentTrip();
                trip.expenses.splice(parseInt(btn.dataset.index), 1);
                selectedExpenses.clear();
                saveData();
                updateUI();
                showToast('Expense deleted!', 'info');
            }
        };
    });
}

function attachItineraryListeners() {
    document.querySelectorAll('.edit-itinerary').forEach(btn => {
        btn.onclick = () => {
            editingItineraryIndex = parseInt(btn.dataset.index);
            const trip = getCurrentTrip();
            openItineraryModal(trip.itinerary[editingItineraryIndex]);
        };
    });

    document.querySelectorAll('.delete-itinerary').forEach(btn => {
        btn.onclick = () => {
            if (confirm('Delete this itinerary item?')) {
                const trip = getCurrentTrip();
                trip.itinerary.splice(parseInt(btn.dataset.index), 1);
                saveData();
                updateUI();
                showToast('Itinerary item deleted!', 'info');
            }
        };
    });
}

function attachTripListeners() {
    document.querySelectorAll('.select-trip').forEach(btn => {
        btn.onclick = () => {
            appData.currentTripId = btn.dataset.id;
            selectedExpenses.clear();
            saveData();
            updateUI();
            showToast('Trip selected!', 'success');
            document.querySelector('[data-bs-target="#home"]').click();
        };
    });

    document.querySelectorAll('.edit-trip').forEach(btn => {
        btn.onclick = () => {
            editingTripId = btn.dataset.id;
            openTripModal(appData.trips.find(t => t.id === editingTripId));
        };
    });

    document.querySelectorAll('.delete-trip').forEach(btn => {
        btn.onclick = () => {
            if (confirm('Delete this trip and all its data?')) {
                const id = btn.dataset.id;
                appData.trips = appData.trips.filter(t => t.id !== id);
                if (appData.currentTripId === id) {
                    appData.currentTripId = appData.trips.length > 0 ? appData.trips[0].id : null;
                }
                saveData();
                updateUI();
                showToast('Trip deleted!', 'info');
            }
        };
    });
}

function attachFriendListeners() {
    document.querySelectorAll('.friend-tag .remove').forEach(btn => {
        btn.onclick = () => {
            const id = btn.dataset.id;
            const friend = appData.friends.find(f => f.id === id);
            if (confirm(`Remove ${friend.name}? They will be removed from all trips.`)) {
                appData.friends = appData.friends.filter(f => f.id !== id);
                appData.trips.forEach(trip => {
                    trip.friendIds = trip.friendIds.filter(fid => fid !== id);
                });
                saveData();
                updateUI();
                showToast('Friend removed!', 'info');
            }
        };
    });
}

function attachCurrencyListeners() {
    document.querySelectorAll('.edit-currency').forEach(btn => {
        btn.onclick = () => {
            const code = btn.dataset.code;
            const rate = prompt(`New rate for ${code} (1 ${code} = ? ${appData.defaultCurrency}):`, appData.currencies[code]);
            const num = safeNumber(rate);
            if (num > 0) {
                appData.currencies[code] = num;
                saveData();
                updateUI();
                showToast('Rate updated!', 'success');
            }
        };
    });

    document.querySelectorAll('.delete-currency').forEach(btn => {
        btn.onclick = () => {
            if (confirm('Delete currency?')) {
                delete appData.currencies[btn.dataset.code];
                saveData();
                updateUI();
                showToast('Currency deleted!', 'info');
            }
        };
    });
}

// ========== PIN MANAGEMENT ==========
function initializePIN() {
    document.getElementById('set-pin-btn').onclick = () => {
        const pin = safeString(document.getElementById('pin-input').value);
        if (/^\d{4}$/.test(pin)) {
            appData.pin = pin;
            saveData();
            showApp();
            showToast('PIN set successfully!', 'success');
        } else {
            showToast('PIN must be 4 digits!', 'danger');
        }
    };

    document.getElementById('verify-pin-btn').onclick = () => {
        const pin = safeString(document.getElementById('pin-input').value);
        if (pin === appData.pin) {
            showApp();
            showToast('Welcome back!', 'success');
        } else {
            showToast('Incorrect PIN!', 'danger');
            document.getElementById('pin-input').value = '';
        }
    };

    document.getElementById('pin-input').onkeypress = (e) => {
        if (e.key === 'Enter') {
            appData.pin ? document.getElementById('verify-pin-btn').click() : document.getElementById('set-pin-btn').click();
        }
    };
}

function showApp() {
    document.getElementById('pin-section').style.display = 'none';
    document.getElementById('app-section').style.display = 'block';
    updateUI();
}

// ========== TRIP SWITCHER ==========
function initializeTripSwitcher() {
    document.getElementById('trip-switcher').onchange = (e) => {
        appData.currentTripId = e.target.value || null;
        selectedExpenses.clear();
        saveData();
        updateUI();
        if (appData.currentTripId) {
            showToast('Trip switched!', 'info');
        }
    };
}

// ========== FRIENDS MANAGEMENT ==========
function initializeFriends() {
    document.getElementById('add-friend-btn').onclick = () => {
        const name = safeString(document.getElementById('new-friend-input').value);
        if (!name) {
            showToast('Please enter a name!', 'danger');
            return;
        }
        if (appData.friends.some(f => f.name.toLowerCase() === name.toLowerCase())) {
            showToast('Friend already exists!', 'warning');
            return;
        }
        appData.friends.push({ id: generateId(), name });
        saveData();
        updateUI();
        document.getElementById('new-friend-input').value = '';
        showToast(`${name} added!`, 'success');
    };

    document.getElementById('new-friend-input').onkeypress = (e) => {
        if (e.key === 'Enter') document.getElementById('add-friend-btn').click();
    };
}

// ========== TRIPS MANAGEMENT ==========
function initializeTrips() {
    document.getElementById('create-trip-btn').onclick = () => {
        editingTripId = null;
        openTripModal();
    };

    document.getElementById('save-trip-btn').onclick = () => {
        const name = safeString(document.getElementById('trip-name-input').value);
        const start = document.getElementById('trip-start-input').value;
        const end = document.getElementById('trip-end-input').value;
        const selectedFriends = Array.from(document.querySelectorAll('.trip-friend-cb:checked')).map(cb => cb.value);

        if (!name) {
            showToast('Please enter trip name!', 'danger');
            return;
        }

        if (start && end && new Date(start) > new Date(end)) {
            showToast('Start date must be before end date!', 'danger');
            return;
        }

        if (editingTripId) {
            const trip = appData.trips.find(t => t.id === editingTripId);
            trip.name = name;
            trip.start = start;
            trip.end = end;
            trip.friendIds = selectedFriends;
            showToast('Trip updated!', 'success');
        } else {
            const newTrip = {
                id: generateId(),
                name,
                start: start || '',
                end: end || '',
                friendIds: selectedFriends,
                expenses: [],
                itinerary: []
            };
            appData.trips.push(newTrip);
            appData.currentTripId = newTrip.id;
            showToast(`Trip "${name}" created!`, 'success');
        }

        saveData();
        updateUI();
        bootstrap.Modal.getInstance(document.getElementById('createTripModal')).hide();

        if (!editingTripId && document.getElementById('add-itinerary-check').checked) {
            setTimeout(() => {
                document.querySelector('[data-bs-target="#itinerary"]').click();
                document.getElementById('add-itinerary-btn').click();
            }, 500);
        }
    };
}

function openTripModal(trip = null) {
    const isEditing = trip !== null;
    document.getElementById('createTripModalLabel').innerHTML = isEditing 
        ? '<i class="bi bi-pencil"></i> Edit Trip' 
        : '<i class="bi bi-suitcase"></i> Create New Trip';

    const container = document.getElementById('trip-friends-selection');
    container.innerHTML = '';
    
    if (appData.friends.length === 0) {
        container.innerHTML = '<p class="text-muted">No friends available. Add friends first.</p>';
    } else {
        appData.friends.forEach(friend => {
            const div = document.createElement('div');
            div.className = 'form-check';
            const isChecked = trip && trip.friendIds.includes(friend.id);
            div.innerHTML = `
                <input class="form-check-input trip-friend-cb" type="checkbox" value="${friend.id}" id="tf-${friend.id}" ${isChecked ? 'checked' : ''}>
                <label class="form-check-label" for="tf-${friend.id}">${friend.name}</label>
            `;
            container.appendChild(div);
        });
    }

    document.getElementById('trip-name-input').value = trip ? trip.name : '';
    document.getElementById('trip-start-input').value = trip ? trip.start : '';
    document.getElementById('trip-end-input').value = trip ? trip.end : '';
    document.getElementById('add-itinerary-check').checked = false;

    new bootstrap.Modal(document.getElementById('createTripModal')).show();
}

// ========== EXPENSES MANAGEMENT ==========
function initializeExpenses() {
    document.getElementById('add-expense-btn').onclick = () => {
        const trip = getCurrentTrip();
        if (!trip.id) {
            showToast('Create or select a trip first!', 'warning');
            return;
        }
        if (getTripFriends(trip).length === 0) {
            showToast('Add friends to the trip first!', 'warning');
            return;
        }
        editingExpenseIndex = -1;
        openExpenseModal();
    };

    document.getElementById('delete-selected-btn').onclick = () => {
        const trip = getCurrentTrip();
        if (selectedExpenses.size === 0) return;

        if (confirm(`Delete ${selectedExpenses.size} selected expense(s)?`)) {
            const indicesToDelete = Array.from(selectedExpenses).sort((a, b) => b - a);
            indicesToDelete.forEach(index => {
                trip.expenses.splice(index, 1);
            });
            selectedExpenses.clear();
            saveData();
            updateUI();
            showToast(`${indicesToDelete.length} expense(s) deleted!`, 'success');
        }
    };

    document.getElementById('save-expense-btn').onclick = saveExpense;
    
    document.getElementById('share-all').onchange = updateExpenseSharing;
    document.getElementById('share-custom').onchange = updateExpenseSharing;
    document.getElementById('split-equal').onchange = updateCustomAmounts;
    document.getElementById('split-custom').onchange = updateCustomAmounts;
}

function openExpenseModal(expense = null) {
    const trip = getCurrentTrip();
    const friends = getTripFriends(trip);

    document.getElementById('expenseModalLabel').innerHTML = expense 
        ? '<i class="bi bi-pencil"></i> Edit Expense' 
        : '<i class="bi bi-receipt"></i> Add Expense';
    
    document.getElementById('expense-desc').value = expense ? expense.desc : '';
    document.getElementById('expense-amount').value = expense ? expense.amount : '';
    document.getElementById('expense-currency').value = expense ? expense.currency : appData.defaultCurrency;
    document.getElementById('expense-date').value = expense ? expense.date : new Date().toISOString().split('T')[0];
    document.getElementById('expense-paid-by').value = expense ? expense.paidBy : '';
    
    if (expense) {
        const allShared = friends.every(f => expense.sharedAmounts[f.name]);
        document.getElementById('share-all').checked = allShared;
        document.getElementById('share-custom').checked = !allShared;
        
        const amounts = Object.values(expense.sharedAmounts || {});
        const isEqual = amounts.every(a => Math.abs(a - amounts[0]) < 0.01);
        document.getElementById('split-equal').checked = isEqual;
        document.getElementById('split-custom').checked = !isEqual;
    } else {
        document.getElementById('share-all').checked = true;
        document.getElementById('share-custom').checked = false;
        document.getElementById('split-equal').checked = true;
        document.getElementById('split-custom').checked = false;
    }

    const paidBySelect = document.getElementById('expense-paid-by');
    paidBySelect.innerHTML = '<option value="">Select...</option>';
    friends.forEach(f => {
        const opt = document.createElement('option');
        opt.value = f.name;
        opt.textContent = f.name;
        paidBySelect.appendChild(opt);
    });
    if (expense) paidBySelect.value = expense.paidBy;

    const currencySelect = document.getElementById('expense-currency');
    currencySelect.innerHTML = '';
    Object.keys(appData.currencies).forEach(code => {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = code;
        currencySelect.appendChild(opt);
    });
    currencySelect.value = expense ? expense.currency : appData.defaultCurrency;

    updateExpenseSharing();
    updateCustomAmounts();

    new bootstrap.Modal(document.getElementById('expenseModal')).show();
}

function updateExpenseSharing() {
    const isCustom = document.getElementById('share-custom').checked;
    const container = document.getElementById('expense-shared-checkboxes');
    container.style.display = isCustom ? 'block' : 'none';
    
    if (isCustom) {
        const trip = getCurrentTrip();
        const friends = getTripFriends(trip);
        container.innerHTML = '<label class="form-label">Select friends:</label>';
        friends.forEach(f => {
            const div = document.createElement('div');
            div.className = 'form-check';
            div.innerHTML = `
                <input class="form-check-input expense-share-cb" type="checkbox" value="${f.name}" id="esc-${f.id}">
                <label class="form-check-label" for="esc-${f.id}">${f.name}</label>
            `;
            container.appendChild(div);
        });
        document.querySelectorAll('.expense-share-cb').forEach(cb => {
            cb.onchange = updateCustomAmounts;
        });
    }
}

function updateCustomAmounts() {
    const isCustomSplit = document.getElementById('split-custom').checked;
    const container = document.getElementById('custom-amounts-container');
    container.style.display = isCustomSplit ? 'block' : 'none';
    
    if (!isCustomSplit) return;

    const trip = getCurrentTrip();
    const friends = getTripFriends(trip);
    const shareAll = document.getElementById('share-all').checked;
    const selected = shareAll ? friends.map(f => f.name) : Array.from(document.querySelectorAll('.expense-share-cb:checked')).map(cb => cb.value);

    container.innerHTML = '<label class="form-label">Enter custom amounts:</label>';
    selected.forEach(name => {
        const div = document.createElement('div');
        div.className = 'input-group mb-2';
        div.innerHTML = `
            <span class="input-group-text" style="min-width: 150px;">${name}</span>
            <input type="number" step="0.01" class="form-control custom-amt" data-friend="${name}" min="0">
        `;
        container.appendChild(div);
    });
}

function saveExpense() {
    const trip = getCurrentTrip();
    const friends = getTripFriends(trip);

    const desc = safeString(document.getElementById('expense-desc').value);
    const amount = safeNumber(document.getElementById('expense-amount').value);
    const currency = document.getElementById('expense-currency').value;
    const date = document.getElementById('expense-date').value;
    const paidBy = document.getElementById('expense-paid-by').value;

    if (!desc || amount <= 0 || !currency || !date || !paidBy) {
        showToast('Please fill all required fields!', 'danger');
        return;
    }

    const shareAll = document.getElementById('share-all').checked;
    const sharedWith = shareAll ? friends.map(f => f.name) : Array.from(document.querySelectorAll('.expense-share-cb:checked')).map(cb => cb.value);

    if (sharedWith.length === 0) {
        showToast('Select at least one person to share with!', 'danger');
        return;
    }

    let sharedAmounts = {};
    const isEqualSplit = document.getElementById('split-equal').checked;

    if (isEqualSplit) {
        const share = amount / sharedWith.length;
        sharedWith.forEach(name => sharedAmounts[name] = share);
    } else {
        let total = 0;
        document.querySelectorAll('.custom-amt').forEach(input => {
            const val = safeNumber(input.value);
            sharedAmounts[input.dataset.friend] = val;
            total += val;
        });

        if (Math.abs(total - amount) > 0.01) {
            showToast(`Custom amounts sum to ${total.toFixed(2)} but total is ${amount.toFixed(2)}!`, 'danger');
            return;
        }
    }

    const expense = { desc, amount, currency, date, paidBy, sharedAmounts };

    if (editingExpenseIndex === -1) {
        trip.expenses.push(expense);
    } else {
        trip.expenses[editingExpenseIndex] = expense;
    }

    saveData();
    updateUI();
    bootstrap.Modal.getInstance(document.getElementById('expenseModal')).hide();
    showToast('Expense saved!', 'success');
}

// ========== ITINERARY MANAGEMENT ==========
function initializeItinerary() {
    document.getElementById('add-itinerary-btn').onclick = () => {
        const trip = getCurrentTrip();
        if (!trip.id) {
            showToast('Create or select a trip first!', 'warning');
            return;
        }
        editingItineraryIndex = -1;
        openItineraryModal();
    };

    document.getElementById('save-itinerary-btn').onclick = saveItinerary;
}

function openItineraryModal(item = null) {
    document.getElementById('itineraryModalLabel').innerHTML = item 
        ? '<i class="bi bi-pencil"></i> Edit Itinerary Item' 
        : '<i class="bi bi-map"></i> Add Itinerary Item';
    
    document.getElementById('itinerary-date').value = item ? item.date : '';
    document.getElementById('itinerary-type').value = item ? item.type : 'hotel';
    document.getElementById('itinerary-title').value = item ? item.title : '';
    document.getElementById('itinerary-description').value = item ? item.description : '';
    document.getElementById('itinerary-cost').value = item ? item.cost : '';
    document.getElementById('itinerary-reference').value = item ? item.reference : '';
    document.getElementById('itinerary-notes').value = item ? item.notes : '';

    const currencySelect = document.getElementById('itinerary-currency');
    currencySelect.innerHTML = '';
    Object.keys(appData.currencies).forEach(code => {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = code;
        currencySelect.appendChild(opt);
    });
    currencySelect.value = item ? item.currency : appData.defaultCurrency;

    new bootstrap.Modal(document.getElementById('itineraryModal')).show();
}

function saveItinerary() {
    const trip = getCurrentTrip();

    const date = document.getElementById('itinerary-date').value;
    const type = document.getElementById('itinerary-type').value;
    const title = safeString(document.getElementById('itinerary-title').value);
    const description = safeString(document.getElementById('itinerary-description').value);
    const cost = safeNumber(document.getElementById('itinerary-cost').value);
    const currency = document.getElementById('itinerary-currency').value;
    const reference = safeString(document.getElementById('itinerary-reference').value);
    const notes = safeString(document.getElementById('itinerary-notes').value);

    if (!date || !type || !title) {
        showToast('Please fill required fields!', 'danger');
        return;
    }

    const item = { date, type, title, description, cost, currency, reference, notes };

    if (editingItineraryIndex === -1) {
        trip.itinerary.push(item);
    } else {
        trip.itinerary[editingItineraryIndex] = item;
    }

    saveData();
    updateUI();
    bootstrap.Modal.getInstance(document.getElementById('itineraryModal')).hide();
    showToast('Itinerary item saved!', 'success');
}

// ========== CURRENCY MANAGEMENT ==========
function initializeCurrency() {
    document.getElementById('default-currency').onchange = (e) => {
        const oldDefault = appData.defaultCurrency;
        appData.defaultCurrency = e.target.value;
        saveData();
        updateUI();
        showToast(`Default currency changed from ${oldDefault} to ${appData.defaultCurrency}`, 'success');
    };

    document.getElementById('add-currency-btn').onclick = () => {
        new bootstrap.Modal(document.getElementById('currencyModal')).show();
    };

    document.getElementById('save-currency-btn').onclick = () => {
        const code = safeString(document.getElementById('currency-code').value).toUpperCase();
        const rate = safeNumber(document.getElementById('exchange-rate').value);

        if (!/^[A-Z]{3}$/.test(code)) {
            showToast('Currency code must be 3 letters!', 'danger');
            return;
        }

        if (rate <= 0) {
            showToast('Rate must be positive!', 'danger');
            return;
        }

        appData.currencies[code] = rate;
        saveData();
        updateUI();
        bootstrap.Modal.getInstance(document.getElementById('currencyModal')).hide();
        showToast('Currency added!', 'success');
    };
}

// Continue in Part 3 with Reports & Export/Import...

// ========== REPORT GENERATION ==========
function openCurrencySelectionModal(action) {
    currentReportAction = action;
    const select = document.getElementById('report-currency-select');
    select.innerHTML = '';
    
    Object.keys(appData.currencies).forEach(code => {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = `${code} (1 ${code} = ${appData.currencies[code]} ${appData.defaultCurrency})`;
        if (code === appData.defaultCurrency) opt.selected = true;
        select.appendChild(opt);
    });
    
    new bootstrap.Modal(document.getElementById('currencySelectModal')).show();
}

function initializeReports() {
    document.getElementById('confirm-currency-btn').onclick = () => {
        selectedReportCurrency = document.getElementById('report-currency-select').value;
        bootstrap.Modal.getInstance(document.getElementById('currencySelectModal')).hide();
        
        if (currentReportAction) {
            currentReportAction(selectedReportCurrency);
        }
    };

    document.getElementById('generate-expense-report').onclick = () => {
        openCurrencySelectionModal(generateExpenseReport);
    };

    document.getElementById('generate-settlement-report').onclick = () => {
        openCurrencySelectionModal(generateSettlementReport);
    };

    document.getElementById('export-expense-pdf').onclick = () => {
        openCurrencySelectionModal(exportExpenseReportPDF);
    };

    document.getElementById('export-expense-excel').onclick = () => {
        openCurrencySelectionModal(exportExpenseReportExcel);
    };

    document.getElementById('export-settlement-pdf').onclick = () => {
        openCurrencySelectionModal(exportSettlementReportPDF);
    };

    document.getElementById('export-settlement-excel').onclick = () => {
        openCurrencySelectionModal(exportSettlementReportExcel);
    };
}

function generateExpenseReport(currency) {
    const trip = getCurrentTrip();
    const output = document.getElementById('report-output');

    if (!trip.id || !trip.expenses || trip.expenses.length === 0) {
        output.innerHTML = '<div class="empty-state py-3"><p class="text-muted">No expenses to report</p></div>';
        return;
    }

    let html = `
        <div class="report-card">
            <div class="report-header">
                <h3>💸 Expense Report</h3>
                <h5>${trip.name}</h5>
                <p class="mb-0">${trip.start && trip.end ? `${formatDate(trip.start)} to ${formatDate(trip.end)}` : 'Dates not set'}</p>
            </div>
            
            <div class="conversion-info">
                <strong><i class="bi bi-info-circle"></i> Currency Information</strong><br>
                All amounts shown in <strong>${currency}</strong> using current exchange rates
            </div>

            <div class="table-responsive">
                <table class="report-table">
                    <thead>
                        <tr>
                            <th>#</th>
                            <th>Date</th>
                            <th>Description</th>
                            <th>Original Amount</th>
                            <th>Original Currency</th>
                            <th>Conversion Rate</th>
                            <th>Amount in ${currency}</th>
                            <th>Paid By</th>
                            <th>Shared By</th>
                        </tr>
                    </thead>
                    <tbody>
    `;

    let totalInReportCurrency = 0;

    trip.expenses.forEach((exp, i) => {
        const convertedAmount = convertCurrency(exp.amount, exp.currency, currency);
        const conversionRate = exp.currency === currency ? 1 : (appData.currencies[exp.currency] / appData.currencies[currency]);
        totalInReportCurrency += convertedAmount;

        const sharedBy = Object.keys(exp.sharedAmounts).join(', ');

        html += `
            <tr>
                <td>${i + 1}</td>
                <td>${formatDate(exp.date)}</td>
                <td><strong>${exp.desc}</strong></td>
                <td class="text-end">${exp.amount.toFixed(2)}</td>
                <td>${exp.currency}</td>
                <td class="text-center">${conversionRate.toFixed(4)}</td>
                <td class="text-end"><strong>${convertedAmount.toFixed(2)}</strong></td>
                <td>${exp.paidBy}</td>
                <td><small>${sharedBy}</small></td>
            </tr>
        `;
    });

    html += `
                    </tbody>
                    <tfoot>
                        <tr style="background: linear-gradient(135deg, #e9ecef, #f8f9fa); font-weight: bold;">
                            <td colspan="6" class="text-end">TOTAL:</td>
                            <td class="text-end" style="font-size: 1.1rem; color: var(--primary);">${formatCurrency(totalInReportCurrency, currency)}</td>
                            <td colspan="2"></td>
                        </tr>
                    </tfoot>
                </table>
            </div>

            <div class="mt-4">
                <h6>📊 Summary Statistics</h6>
                <div class="row">
                    <div class="col-md-3">
                        <div class="card text-center bg-light">
                            <div class="card-body">
                                <h6>Total Expenses</h6>
                                <h4>${formatCurrency(totalInReportCurrency, currency)}</h4>
                            </div>
                        </div>
                    </div>
                    <div class="col-md-3">
                        <div class="card text-center bg-light">
                            <div class="card-body">
                                <h6>Number of Expenses</h6>
                                <h4>${trip.expenses.length}</h4>
                            </div>
                        </div>
                    </div>
                    <div class="col-md-3">
                        <div class="card text-center bg-light">
                            <div class="card-body">
                                <h6>Friends</h6>
                                <h4>${getTripFriends(trip).length}</h4>
                            </div>
                        </div>
                    </div>
                    <div class="col-md-3">
                        <div class="card text-center bg-light">
                            <div class="card-body">
                                <h6>Avg/Person</h6>
                                <h4>${formatCurrency(totalInReportCurrency / Math.max(getTripFriends(trip).length, 1), currency)}</h4>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;

    output.innerHTML = html;
    showToast('Expense report generated!', 'success');
}

function generateSettlementReport(currency) {
    const trip = getCurrentTrip();
    const output = document.getElementById('report-output');

    if (!trip.id || !trip.expenses || trip.expenses.length === 0) {
        output.innerHTML = '<div class="empty-state py-3"><p class="text-muted">No expenses to report</p></div>';
        return;
    }

    const friends = getTripFriends(trip);
    const balances = {};
    friends.forEach(f => balances[f.name] = 0);

    trip.expenses.forEach(exp => {
        Object.entries(exp.sharedAmounts).forEach(([name, amount]) => {
            if (balances[name] !== undefined) {
                const amountInCurrency = convertCurrency(amount, exp.currency, currency);
                balances[name] -= amountInCurrency;
            }
        });
        if (balances[exp.paidBy] !== undefined) {
            const amountInCurrency = convertCurrency(exp.amount, exp.currency, currency);
            balances[exp.paidBy] += amountInCurrency;
        }
    });

    const creditors = [], debtors = [];
    Object.entries(balances).forEach(([name, bal]) => {
        if (bal > 0.01) creditors.push({ name, amount: bal });
        else if (bal < -0.01) debtors.push({ name, amount: -bal });
    });

    creditors.sort((a, b) => b.amount - a.amount);
    debtors.sort((a, b) => b.amount - a.amount);

    const transactions = [];
    let i = 0, j = 0;
    while (i < creditors.length && j < debtors.length) {
        const amount = Math.min(creditors[i].amount, debtors[j].amount);
        transactions.push({ from: debtors[j].name, to: creditors[i].name, amount });
        creditors[i].amount -= amount;
        debtors[j].amount -= amount;
        if (creditors[i].amount < 0.01) i++;
        if (debtors[j].amount < 0.01) j++;
    }

    let html = `
        <div class="report-card">
            <div class="report-header">
                <h3>🤝 Settlement Summary</h3>
                <h5>${trip.name}</h5>
                <p class="mb-0">${trip.start && trip.end ? `${formatDate(trip.start)} to ${formatDate(trip.end)}` : 'Dates not set'}</p>
            </div>
            
            <div class="conversion-info">
                <strong><i class="bi bi-info-circle"></i> Currency Information</strong><br>
                All settlements calculated in <strong>${currency}</strong> using current exchange rates
            </div>

            <h5 class="mt-4 mb-3">💰 Who Pays Whom</h5>
    `;

    if (transactions.length === 0) {
        html += '<div class="alert alert-success"><h5>✅ All Settled!</h5><p class="mb-0">Everyone is even. No payments needed.</p></div>';
    } else {
        html += `
            <div class="table-responsive">
                <table class="report-table">
                    <thead>
                        <tr>
                            <th>#</th>
                            <th>From</th>
                            <th>To</th>
                            <th>Amount (${currency})</th>
                        </tr>
                    </thead>
                    <tbody>
        `;

        transactions.forEach((t, idx) => {
            html += `
                <tr>
                    <td>${idx + 1}</td>
                    <td><strong>${t.from}</strong></td>
                    <td><strong>${t.to}</strong></td>
                    <td class="text-end" style="font-size: 1.1rem; color: var(--success);"><strong>${formatCurrency(t.amount, currency)}</strong></td>
                </tr>
            `;
        });

        html += `
                    </tbody>
                </table>
            </div>
        `;
    }

    html += `
        <h5 class="mt-4 mb-3">👤 Individual Balances</h5>
        <div class="table-responsive">
            <table class="report-table">
                <thead>
                    <tr>
                        <th>Person</th>
                        <th>Status</th>
                        <th class="text-end">Balance (${currency})</th>
                    </tr>
                </thead>
                <tbody>
    `;

    Object.entries(balances).forEach(([name, bal]) => {
        let status, className, balText;
        if (bal > 0.01) {
            status = '📈 Gets back';
            className = 'success';
            balText = formatCurrency(bal, currency);
        } else if (bal < -0.01) {
            status = '📉 Owes';
            className = 'danger';
            balText = formatCurrency(-bal, currency);
        } else {
            status = '✅ Settled';
            className = 'secondary';
            balText = formatCurrency(0, currency);
        }

        html += `
            <tr>
                <td><strong>${name}</strong></td>
                <td class="text-${className}"><strong>${status}</strong></td>
                <td class="text-end text-${className}"><strong>${balText}</strong></td>
            </tr>
        `;
    });

    html += `
                </tbody>
            </table>
        </div>

        <h6 class="mt-4 mb-2">📊 Exchange Rates Used</h6>
        <div class="table-responsive">
            <table class="table table-sm table-bordered">
                <thead class="table-light">
                    <tr>
                        <th>Currency</th>
                        <th>Rate to ${currency}</th>
                    </tr>
                </thead>
                <tbody>
    `;

    Object.entries(appData.currencies).forEach(([code, rate]) => {
        const rateToReportCurrency = code === currency ? 1 : (rate / appData.currencies[currency]);
        html += `
            <tr>
                <td><strong>${code}</strong></td>
                <td>1 ${code} = ${rateToReportCurrency.toFixed(4)} ${currency}</td>
            </tr>
        `;
    });

    html += `
                </tbody>
            </table>
        </div>
        </div>
    `;

    output.innerHTML = html;
    showToast('Settlement report generated!', 'success');
}

// ========== PDF EXPORTS ==========
function exportExpenseReportPDF(currency) {
    const trip = getCurrentTrip();
    if (!trip.id || !trip.expenses || trip.expenses.length === 0) {
        showToast('No expenses to export!', 'warning');
        return;
    }

    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF('l', 'mm', 'a4');

        doc.setFontSize(20);
        doc.setFont(undefined, 'bold');
        doc.text('Expense Report', 148, 15, { align: 'center' });
        
        doc.setFontSize(14);
        doc.text(trip.name, 148, 25, { align: 'center' });
        
        doc.setFontSize(10);
        doc.setFont(undefined, 'normal');
        if (trip.start && trip.end) {
            doc.text(`${formatDate(trip.start)} to ${formatDate(trip.end)}`, 148, 32, { align: 'center' });
        }
        doc.text(`Report Currency: ${currency}`, 148, 38, { align: 'center' });
        doc.text(`Generated: ${new Date().toLocaleString()}`, 148, 44, { align: 'center' });

        const tableData = trip.expenses.map((exp, i) => {
            const convertedAmount = convertCurrency(exp.amount, exp.currency, currency);
            const conversionRate = exp.currency === currency ? 1 : (appData.currencies[exp.currency] / appData.currencies[currency]);
            const sharedBy = Object.keys(exp.sharedAmounts).join(', ');
            
            return [
                i + 1,
                formatDate(exp.date),
                exp.desc,
                `${exp.amount.toFixed(2)} ${exp.currency}`,
                conversionRate.toFixed(4),
                `${convertedAmount.toFixed(2)} ${currency}`,
                exp.paidBy,
                sharedBy
            ];
        });

        const total = trip.expenses.reduce((sum, exp) => {
            return sum + convertCurrency(exp.amount, exp.currency, currency);
        }, 0);

        doc.autoTable({
            startY: 50,
            head: [['#', 'Date', 'Description', 'Original', 'Rate', `Amount (${currency})`, 'Paid By', 'Shared By']],
            body: tableData,
            foot: [['', '', '', '', 'TOTAL:', `${total.toFixed(2)} ${currency}`, '', '']],
            theme: 'grid',
            styles: { fontSize: 8, cellPadding: 2 },
            headStyles: { fillColor: [102, 126, 234], fontStyle: 'bold' },
            footStyles: { fillColor: [233, 236, 239], fontStyle: 'bold', fontSize: 10 }
        });

        doc.save(`${trip.name}_Expense_Report_${currency}.pdf`);
        showToast('Expense report PDF exported!', 'success');
    } catch (e) {
        console.error(e);
        showToast('Error exporting PDF!', 'danger');
    }
}

function exportSettlementReportPDF(currency) {
    const trip = getCurrentTrip();
    if (!trip.id || !trip.expenses || trip.expenses.length === 0) {
        showToast('No expenses to export!', 'warning');
        return;
    }

    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();

        const friends = getTripFriends(trip);
        const balances = {};
        friends.forEach(f => balances[f.name] = 0);

        trip.expenses.forEach(exp => {
            Object.entries(exp.sharedAmounts).forEach(([name, amount]) => {
                if (balances[name] !== undefined) {
                    const amountInCurrency = convertCurrency(amount, exp.currency, currency);
                    balances[name] -= amountInCurrency;
                }
            });
            if (balances[exp.paidBy] !== undefined) {
                const amountInCurrency = convertCurrency(exp.amount, exp.currency, currency);
                balances[exp.paidBy] += amountInCurrency;
            }
        });

        const creditors = [], debtors = [];
        Object.entries(balances).forEach(([name, bal]) => {
            if (bal > 0.01) creditors.push({ name, amount: bal });
            else if (bal < -0.01) debtors.push({ name, amount: -bal });
        });

        creditors.sort((a, b) => b.amount - a.amount);
        debtors.sort((a, b) => b.amount - a.amount);

        const transactions = [];
        let i = 0, j = 0;
        while (i < creditors.length && j < debtors.length) {
            const amount = Math.min(creditors[i].amount, debtors[j].amount);
            transactions.push({ from: debtors[j].name, to: creditors[i].name, amount });
            creditors[i].amount -= amount;
            debtors[j].amount -= amount;
            if (creditors[i].amount < 0.01) i++;
            if (debtors[j].amount < 0.01) j++;
        }

        doc.setFontSize(20);
        doc.setFont(undefined, 'bold');
        doc.text('Settlement Summary', 105, 20, { align: 'center' });
        
        doc.setFontSize(14);
        doc.text(trip.name, 105, 30, { align: 'center' });
        
        doc.setFontSize(10);
        doc.setFont(undefined, 'normal');
        if (trip.start && trip.end) {
            doc.text(`${formatDate(trip.start)} to ${formatDate(trip.end)}`, 105, 37, { align: 'center' });
        }
        doc.text(`Currency: ${currency}`, 105, 43, { align: 'center' });
        doc.text(`Generated: ${new Date().toLocaleString()}`, 105, 49, { align: 'center' });

        let y = 60;

        if (transactions.length === 0) {
            doc.setFontSize(14);
            doc.setTextColor(0, 128, 0);
            doc.text('All Settled! No payments needed.', 105, y, { align: 'center' });
        } else {
            doc.setFontSize(12);
            doc.setFont(undefined, 'bold');
            doc.text('Who Pays Whom:', 20, y);
            y += 10;

            const settlementData = transactions.map((t, idx) => [
                idx + 1,
                t.from,
                t.to,
                `${t.amount.toFixed(2)} ${currency}`
            ]);

            doc.autoTable({
                startY: y,
                head: [['#', 'From', 'To', 'Amount']],
                body: settlementData,
                theme: 'grid',
                headStyles: { fillColor: [102, 126, 234] }
            });

            y = doc.lastAutoTable.finalY + 15;
        }

        doc.setFontSize(12);
        doc.setFont(undefined, 'bold');
        doc.setTextColor(0, 0, 0);
        doc.text('Individual Balances:', 20, y);
        y += 10;

        const balanceData = Object.entries(balances).map(([name, bal]) => {
            let status;
            if (bal > 0.01) status = `Gets back ${bal.toFixed(2)} ${currency}`;
            else if (bal < -0.01) status = `Owes ${(-bal).toFixed(2)} ${currency}`;
            else status = 'Settled';
            return [name, status];
        });

        doc.autoTable({
            startY: y,
            head: [['Person', 'Balance']],
            body: balanceData,
            theme: 'striped',
            headStyles: { fillColor: [102, 126, 234] }
        });

        doc.save(`${trip.name}_Settlement_Summary_${currency}.pdf`);
        showToast('Settlement report PDF exported!', 'success');
    } catch (e) {
        console.error(e);
        showToast('Error exporting PDF!', 'danger');
    }
}

// ========== EXCEL EXPORTS ==========
function exportExpenseReportExcel(currency) {
    const trip = getCurrentTrip();
    if (!trip.id || !trip.expenses || trip.expenses.length === 0) {
        showToast('No expenses to export!', 'warning');
        return;
    }

    try {
        const data = trip.expenses.map((exp, i) => {
            const convertedAmount = convertCurrency(exp.amount, exp.currency, currency);
            const conversionRate = exp.currency === currency ? 1 : (appData.currencies[exp.currency] / appData.currencies[currency]);
            
            return {
                '#': i + 1,
                'Date': formatDate(exp.date),
                'Description': exp.desc,
                'Original Amount': exp.amount,
                'Original Currency': exp.currency,
                'Conversion Rate': conversionRate.toFixed(4),
                [`Amount in ${currency}`]: convertedAmount.toFixed(2),
                'Paid By': exp.paidBy,
                'Shared By': Object.keys(exp.sharedAmounts).join(', ')
            };
        });

        const ws = XLSX.utils.json_to_sheet(data);
        ws['!cols'] = [
            { wch: 5 }, { wch: 12 }, { wch: 30 }, { wch: 15 }, 
            { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 30 }
        ];

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Expenses');
        
        XLSX.writeFile(wb, `${trip.name}_Expense_Report_${currency}.xlsx`);
        showToast('Expense report Excel exported!', 'success');
    } catch (e) {
        console.error(e);
        showToast('Error exporting Excel!', 'danger');
    }
}

function exportSettlementReportExcel(currency) {
    const trip = getCurrentTrip();
    if (!trip.id || !trip.expenses || trip.expenses.length === 0) {
        showToast('No expenses to export!', 'warning');
        return;
    }

    try {
        const friends = getTripFriends(trip);
        const balances = {};
        friends.forEach(f => balances[f.name] = 0);

        trip.expenses.forEach(exp => {
            Object.entries(exp.sharedAmounts).forEach(([name, amount]) => {
                if (balances[name] !== undefined) {
                    const amountInCurrency = convertCurrency(amount, exp.currency, currency);
                    balances[name] -= amountInCurrency;
                }
            });
            if (balances[exp.paidBy] !== undefined) {
                const amountInCurrency = convertCurrency(exp.amount, exp.currency, currency);
                balances[exp.paidBy] += amountInCurrency;
            }
        });

        const creditors = [], debtors = [];
        Object.entries(balances).forEach(([name, bal]) => {
            if (bal > 0.01) creditors.push({ name, amount: bal });
            else if (bal < -0.01) debtors.push({ name, amount: -bal });
        });

        creditors.sort((a, b) => b.amount - a.amount);
        debtors.sort((a, b) => b.amount - a.amount);

        const transactions = [];
        let i = 0, j = 0;
        while (i < creditors.length && j < debtors.length) {
            const amount = Math.min(creditors[i].amount, debtors[j].amount);
            transactions.push({ from: debtors[j].name, to: creditors[i].name, amount });
            creditors[i].amount -= amount;
            debtors[j].amount -= amount;
            if (creditors[i].amount < 0.01) i++;
            if (debtors[j].amount < 0.01) j++;
        }

        const wb = XLSX.utils.book_new();

        const settlementData = transactions.map((t, idx) => ({
            '#': idx + 1,
            'From': t.from,
            'To': t.to,
            [`Amount (${currency})`]: t.amount.toFixed(2)
        }));

        const ws1 = XLSX.utils.json_to_sheet(settlementData.length > 0 ? settlementData : [{'Message': 'All Settled!'}]);
        XLSX.utils.book_append_sheet(wb, ws1, 'Settlements');

        const balanceData = Object.entries(balances).map(([name, bal]) => {
            let status;
            if (bal > 0.01) status = 'Gets back';
            else if (bal < -0.01) status = 'Owes';
            else status = 'Settled';

            return {
                'Person': name,
                'Status': status,
                [`Balance (${currency})`]: Math.abs(bal).toFixed(2)
            };
        });

        const ws2 = XLSX.utils.json_to_sheet(balanceData);
        XLSX.utils.book_append_sheet(wb, ws2, 'Balances');

        XLSX.writeFile(wb, `${trip.name}_Settlement_Summary_${currency}.xlsx`);
        showToast('Settlement report Excel exported!', 'success');
    } catch (e) {
        console.error(e);
        showToast('Error exporting Excel!', 'danger');
    }
}

// Continue in Part 4 with Export/Import for all tabs...
// ========== HOME TAB EXPORTS/IMPORTS ==========
function initializeHomeExports() {
    document.getElementById('home-export-json').onclick = () => {
        const trip = getCurrentTrip();
        if (!trip.id) {
            showToast('No trip selected!', 'warning');
            return;
        }

        const data = {
            tripName: trip.name,
            dates: { start: trip.start, end: trip.end },
            friends: getTripFriends(trip).map(f => f.name),
            expenses: trip.expenses,
            exportDate: new Date().toISOString()
        };

        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${trip.name}_Expenses_${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Expenses exported to JSON!', 'success');
    };

    document.getElementById('home-export-excel').onclick = () => {
        const trip = getCurrentTrip();
        if (!trip.id || !trip.expenses || trip.expenses.length === 0) {
            showToast('No expenses to export!', 'warning');
            return;
        }

        try {
            const data = trip.expenses.map((exp, i) => ({
                '#': i + 1,
                'Date': formatDate(exp.date),
                'Description': exp.desc,
                'Amount': exp.amount,
                'Currency': exp.currency,
                'Paid By': exp.paidBy,
                'Shared By': Object.keys(exp.sharedAmounts).join(', ')
            }));

            const ws = XLSX.utils.json_to_sheet(data);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Expenses');
            XLSX.writeFile(wb, `${trip.name}_Expenses.xlsx`);
            showToast('Expenses exported to Excel!', 'success');
        } catch (e) {
            console.error(e);
            showToast('Error exporting Excel!', 'danger');
        }
    };

    document.getElementById('home-export-pdf').onclick = () => {
        const trip = getCurrentTrip();
        if (!trip.id || !trip.expenses || trip.expenses.length === 0) {
            showToast('No expenses to export!', 'warning');
            return;
        }

        try {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();

            doc.setFontSize(18);
            doc.setFont(undefined, 'bold');
            doc.text(trip.name, 105, 20, { align: 'center' });
            
            doc.setFontSize(12);
            doc.setFont(undefined, 'normal');
            doc.text('Expenses List', 105, 30, { align: 'center' });

            const tableData = trip.expenses.map((exp, i) => [
                i + 1,
                formatDate(exp.date),
                exp.desc,
                `${exp.amount} ${exp.currency}`,
                exp.paidBy
            ]);

            doc.autoTable({
                startY: 40,
                head: [['#', 'Date', 'Description', 'Amount', 'Paid By']],
                body: tableData,
                theme: 'grid',
                headStyles: { fillColor: [102, 126, 234] }
            });

            doc.save(`${trip.name}_Expenses.pdf`);
            showToast('Expenses exported to PDF!', 'success');
        } catch (e) {
            console.error(e);
            showToast('Error exporting PDF!', 'danger');
        }
    };

    document.getElementById('home-import-json').onclick = () => {
        document.getElementById('file-home-import').click();
    };

    document.getElementById('file-home-import').onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const data = JSON.parse(event.target.result);
                const trip = getCurrentTrip();
                
                if (!trip.id) {
                    showToast('Please select a trip first!', 'warning');
                    return;
                }

                if (confirm('Import expenses? This will add to existing expenses.')) {
                    if (Array.isArray(data.expenses)) {
                        trip.expenses.push(...data.expenses);
                        saveData();
                        updateUI();
                        showToast(`Imported ${data.expenses.length} expenses!`, 'success');
                    } else {
                        showToast('Invalid data format!', 'danger');
                    }
                }
            } catch (err) {
                console.error(err);
                showToast('Invalid JSON file!', 'danger');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };
}

// ========== ITINERARY TAB EXPORTS/IMPORTS ==========
function initializeItineraryExports() {
    document.getElementById('itinerary-export-json').onclick = () => {
        const trip = getCurrentTrip();
        if (!trip.id || !trip.itinerary || trip.itinerary.length === 0) {
            showToast('No itinerary to export!', 'warning');
            return;
        }

        const blob = new Blob([JSON.stringify(trip.itinerary, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${trip.name}_Itinerary.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Itinerary exported to JSON!', 'success');
    };

    document.getElementById('itinerary-export-excel').onclick = () => {
        const trip = getCurrentTrip();
        if (!trip.id || !trip.itinerary || trip.itinerary.length === 0) {
            showToast('No itinerary to export!', 'warning');
            return;
        }

        try {
            const data = trip.itinerary.map((item, i) => ({
                '#': i + 1,
                'Date': formatDate(item.date),
                'Type': item.type,
                'Title': item.title,
                'Description': item.description || '',
                'Cost': item.cost || '',
                'Currency': item.currency || '',
                'Reference': item.reference || '',
                'Notes': item.notes || ''
            }));

            const ws = XLSX.utils.json_to_sheet(data);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Itinerary');
            XLSX.writeFile(wb, `${trip.name}_Itinerary.xlsx`);
            showToast('Itinerary exported to Excel!', 'success');
        } catch (e) {
            console.error(e);
            showToast('Error exporting Excel!', 'danger');
        }
    };

    document.getElementById('itinerary-export-pdf').onclick = () => {
        const trip = getCurrentTrip();
        if (!trip.id || !trip.itinerary || trip.itinerary.length === 0) {
            showToast('No itinerary to export!', 'warning');
            return;
        }

        try {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();

            doc.setFontSize(18);
            doc.setFont(undefined, 'bold');
            doc.text(`${trip.name} - Itinerary`, 105, 20, { align: 'center' });

            let y = 35;
            const sorted = [...trip.itinerary].sort((a, b) => new Date(a.date) - new Date(b.date));

            sorted.forEach((item, i) => {
                if (y > 270) {
                    doc.addPage();
                    y = 20;
                }

                doc.setFontSize(12);
                doc.setFont(undefined, 'bold');
                doc.text(`${i + 1}. ${item.title}`, 20, y);
                y += 7;

                doc.setFontSize(10);
                doc.setFont(undefined, 'normal');
                doc.text(`${formatDate(item.date)} | ${item.type}`, 20, y);
                y += 6;

                if (item.cost) {
                    doc.text(`Cost: ${item.cost} ${item.currency}`, 20, y);
                    y += 6;
                }

                if (item.description) {
                    const lines = doc.splitTextToSize(item.description, 170);
                    doc.text(lines, 20, y);
                    y += lines.length * 6;
                }

                y += 5;
            });

            doc.save(`${trip.name}_Itinerary.pdf`);
            showToast('Itinerary exported to PDF!', 'success');
        } catch (e) {
            console.error(e);
            showToast('Error exporting PDF!', 'danger');
        }
    };

    document.getElementById('itinerary-import-json').onclick = () => {
        document.getElementById('file-itinerary-import-json').click();
    };

    document.getElementById('file-itinerary-import-json').onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const data = JSON.parse(event.target.result);
                const trip = getCurrentTrip();

                if (!trip.id) {
                    showToast('Please select a trip first!', 'warning');
                    return;
                }

                if (confirm('Import itinerary? This will add to existing items.')) {
                    if (Array.isArray(data)) {
                        trip.itinerary.push(...data);
                    } else {
                        trip.itinerary.push(data);
                    }
                    saveData();
                    updateUI();
                    showToast('Itinerary imported!', 'success');
                }
            } catch (err) {
                console.error(err);
                showToast('Invalid JSON file!', 'danger');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    document.getElementById('itinerary-import-csv').onclick = () => {
        document.getElementById('file-itinerary-import-csv').click();
    };

    document.getElementById('file-itinerary-import-csv').onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const csv = event.target.result;
                const lines = csv.split('\n');
                const headers = lines[0].split(',').map(h => h.trim());

                const trip = getCurrentTrip();
                if (!trip.id) {
                    showToast('Please select a trip first!', 'warning');
                    return;
                }

                const items = [];
                for (let i = 1; i < lines.length; i++) {
                    if (!lines[i].trim()) continue;
                    const values = lines[i].split(',').map(v => v.trim());
                    const item = {
                        date: values[headers.indexOf('Date')] || '',
                        type: values[headers.indexOf('Type')] || 'other',
                        title: values[headers.indexOf('Title')] || '',
                        description: values[headers.indexOf('Description')] || '',
                        cost: parseFloat(values[headers.indexOf('Cost')]) || 0,
                        currency: values[headers.indexOf('Currency')] || appData.defaultCurrency,
                        reference: values[headers.indexOf('Reference')] || '',
                        notes: values[headers.indexOf('Notes')] || ''
                    };
                    items.push(item);
                }

                if (confirm(`Import ${items.length} itinerary items?`)) {
                    trip.itinerary.push(...items);
                    saveData();
                    updateUI();
                    showToast(`Imported ${items.length} items!`, 'success');
                }
            } catch (err) {
                console.error(err);
                showToast('Error parsing CSV!', 'danger');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };
}

// ========== TRIPS TAB EXPORTS/IMPORTS ==========
function initializeTripsExports() {
    document.getElementById('trips-export-json').onclick = () => {
        if (appData.trips.length === 0) {
            showToast('No trips to export!', 'warning');
            return;
        }

        const data = appData.trips.map(trip => ({
            name: trip.name,
            start: trip.start,
            end: trip.end,
            friendIds: trip.friendIds,
            friendNames: getTripFriends(trip).map(f => f.name),
            expenseCount: trip.expenses.length,
            itineraryCount: trip.itinerary.length
        }));

        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `All_Trips_${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Trips exported to JSON!', 'success');
    };

    document.getElementById('trips-export-excel').onclick = () => {
        if (appData.trips.length === 0) {
            showToast('No trips to export!', 'warning');
            return;
        }

        try {
            const data = appData.trips.map((trip, i) => ({
                '#': i + 1,
                'Trip Name': trip.name,
                'Start Date': trip.start ? formatDate(trip.start) : 'Not set',
                'End Date': trip.end ? formatDate(trip.end) : 'Not set',
                'Friends': getTripFriends(trip).map(f => f.name).join(', '),
                'Expenses': trip.expenses.length,
                'Itinerary Items': trip.itinerary.length
            }));

            const ws = XLSX.utils.json_to_sheet(data);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Trips');
            XLSX.writeFile(wb, `All_Trips.xlsx`);
            showToast('Trips exported to Excel!', 'success');
        } catch (e) {
            console.error(e);
            showToast('Error exporting Excel!', 'danger');
        }
    };

    document.getElementById('trips-export-pdf').onclick = () => {
        if (appData.trips.length === 0) {
            showToast('No trips to export!', 'warning');
            return;
        }

        try {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();

            doc.setFontSize(18);
            doc.setFont(undefined, 'bold');
            doc.text('My Trips', 105, 20, { align: 'center' });

            const tableData = appData.trips.map((trip, i) => [
                i + 1,
                trip.name,
                trip.start ? formatDate(trip.start) : 'Not set',
                trip.end ? formatDate(trip.end) : 'Not set',
                getTripFriends(trip).length,
                trip.expenses.length
            ]);

            doc.autoTable({
                startY: 30,
                head: [['#', 'Trip Name', 'Start', 'End', 'Friends', 'Expenses']],
                body: tableData,
                theme: 'grid',
                headStyles: { fillColor: [102, 126, 234] }
            });

            doc.save('All_Trips.pdf');
            showToast('Trips exported to PDF!', 'success');
        } catch (e) {
            console.error(e);
            showToast('Error exporting PDF!', 'danger');
        }
    };

    document.getElementById('trips-import-json').onclick = () => {
        showToast('Use full backup import in Settings for trips import.', 'info');
    };
}

// ========== FRIENDS TAB EXPORTS/IMPORTS ==========
function initializeFriendsExports() {
    document.getElementById('friends-export-json').onclick = () => {
        if (appData.friends.length === 0) {
            showToast('No friends to export!', 'warning');
            return;
        }

        const blob = new Blob([JSON.stringify(appData.friends, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Friends_List_${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Friends exported to JSON!', 'success');
    };

    document.getElementById('friends-export-excel').onclick = () => {
        if (appData.friends.length === 0) {
            showToast('No friends to export!', 'warning');
            return;
        }

        try {
            const data = appData.friends.map((friend, i) => ({
                '#': i + 1,
                'Name': friend.name,
                'ID': friend.id
            }));

            const ws = XLSX.utils.json_to_sheet(data);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Friends');
            XLSX.writeFile(wb, 'Friends_List.xlsx');
            showToast('Friends exported to Excel!', 'success');
        } catch (e) {
            console.error(e);
            showToast('Error exporting Excel!', 'danger');
        }
    };

    document.getElementById('friends-export-pdf').onclick = () => {
        if (appData.friends.length === 0) {
            showToast('No friends to export!', 'warning');
            return;
        }

        try {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();

            doc.setFontSize(18);
            doc.setFont(undefined, 'bold');
            doc.text('Friends List', 105, 20, { align: 'center' });

            const tableData = appData.friends.map((friend, i) => [i + 1, friend.name]);

            doc.autoTable({
                startY: 30,
                head: [['#', 'Name']],
                body: tableData,
                theme: 'grid',
                headStyles: { fillColor: [102, 126, 234] }
            });

            doc.save('Friends_List.pdf');
            showToast('Friends exported to PDF!', 'success');
        } catch (e) {
            console.error(e);
            showToast('Error exporting PDF!', 'danger');
        }
    };

    document.getElementById('friends-import-json').onclick = () => {
        document.getElementById('file-friends-import').click();
    };

    document.getElementById('file-friends-import').onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const data = JSON.parse(event.target.result);

                if (confirm('Import friends? Duplicates will be skipped.')) {
                    let imported = 0;
                    if (Array.isArray(data)) {
                        data.forEach(friend => {
                            if (friend.name && !appData.friends.some(f => f.name.toLowerCase() === friend.name.toLowerCase())) {
                                appData.friends.push({
                                    id: friend.id || generateId(),
                                    name: friend.name
                                });
                                imported++;
                            }
                        });
                    }
                    saveData();
                    updateUI();
                    showToast(`Imported ${imported} friends!`, 'success');
                }
            } catch (err) {
                console.error(err);
                showToast('Invalid JSON file!', 'danger');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };
}

// ========== SETTINGS TAB EXPORTS/IMPORTS ==========
function initializeSettingsExports() {
    document.getElementById('settings-export-all').onclick = () => {
        try {
            const backupData = {
                version: '3.2',
                exportDate: new Date().toISOString(),
                data: {
                    friends: appData.friends,
                    trips: appData.trips,
                    currencies: appData.currencies,
                    defaultCurrency: appData.defaultCurrency,
                    currentTripId: appData.currentTripId
                }
            };

            const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `ExpenseSplitter_FullBackup_${Date.now()}.json`;
            a.click();
            URL.revokeObjectURL(url);
            showToast('Full backup exported successfully!', 'success');
        } catch (e) {
            console.error(e);
            showToast('Error exporting backup!', 'danger');
        }
    };

    document.getElementById('settings-import-all').onclick = () => {
        document.getElementById('file-settings-import').click();
    };

    document.getElementById('file-settings-import').onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const backup = JSON.parse(event.target.result);

                if (confirm('⚠️ RESTORE FROM BACKUP?\n\nThis will REPLACE all current data!\n\nMake sure you have exported your current data first.')) {
                    if (confirm('Are you ABSOLUTELY sure? This cannot be undone!')) {
                        if (backup.data) {
                            appData.friends = backup.data.friends || [];
                            appData.trips = backup.data.trips || [];
                            appData.currencies = backup.data.currencies || { NRS: 1, USD: 133, EUR: 147, INR: 1.60, GBP: 168 };
                            appData.defaultCurrency = backup.data.defaultCurrency || 'NRS';
                            appData.currentTripId = backup.data.currentTripId || null;

                            // Validate current trip exists
                            if (!appData.trips.find(t => t.id === appData.currentTripId)) {
                                appData.currentTripId = appData.trips.length > 0 ? appData.trips[0].id : null;
                            }

                            saveData();
                            updateUI();
                            showToast('✅ Backup restored successfully!', 'success');
                        } else {
                            showToast('Invalid backup file format!', 'danger');
                        }
                    }
                }
            } catch (err) {
                console.error(err);
                showToast('Invalid backup file!', 'danger');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    document.getElementById('reset-pin-btn').onclick = () => {
        if (confirm('Reset PIN? You will be logged out and need to set a new PIN.')) {
            appData.pin = null;
            saveData();
            showToast('PIN reset! Reloading...', 'info');
            setTimeout(() => location.reload(), 1500);
        }
    };

    document.getElementById('clear-all-btn').onclick = () => {
        if (confirm('⚠️ DELETE ALL DATA?\n\nThis will permanently delete:\n- All trips\n- All expenses\n- All friends\n- All itineraries\n- All settings\n\nThis CANNOT be undone!')) {
            if (confirm('Type YES in the next prompt to confirm')) {
                const confirmation = prompt('Type YES to confirm deletion:');
                if (confirmation === 'YES') {
                    localStorage.clear();
                    showToast('All data cleared! Reloading...', 'info');
                    setTimeout(() => location.reload(), 1500);
                } else {
                    showToast('Deletion cancelled.', 'info');
                }
            }
        }
    };
}

// ========== INITIALIZATION ==========
function initializeApp() {
    console.log('%c💰 Expense Splitter Pro v3.2', 'color: #667eea; font-size: 20px; font-weight: bold;');
    console.log('%c✨ Ultimate Edition - Initializing...', 'color: #764ba2; font-size: 14px;');

    // Load data
    loadData();

    // Initialize all modules
    initializePIN();
    initializeTripSwitcher();
    initializeFriends();
    initializeTrips();
    initializeExpenses();
    initializeItinerary();
    initializeCurrency();
    initializeReports();
    
    // Initialize exports/imports
    initializeHomeExports();
    initializeItineraryExports();
    initializeTripsExports();
    initializeFriendsExports();
    initializeSettingsExports();

    // Setup PIN UI
    if (appData.pin) {
        document.getElementById('set-pin-btn').style.display = 'none';
        document.getElementById('verify-pin-btn').style.display = 'block';
    } else {
        document.getElementById('set-pin-btn').style.display = 'block';
        document.getElementById('verify-pin-btn').style.display = 'none';
    }

    // Auto-save every 30 seconds
    setInterval(() => {
        if (appData.pin && document.getElementById('app-section').style.display === 'block') {
            saveData();
        }
    }, 30000);

    // Prevent accidental page close
    window.addEventListener('beforeunload', (e) => {
        const trip = getCurrentTrip();
        if (trip.expenses && trip.expenses.length > 0) {
            e.preventDefault();
            e.returnValue = '';
        }
    });

    console.log('%c✅ App Ready!', 'color: #06d6a0; font-size: 16px; font-weight: bold;');
}

// ========== SERVICE WORKER ==========
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js')
            .then(registration => {
                console.log('✅ ServiceWorker registered:', registration.scope);
            })
            .catch(err => {
                console.log('❌ ServiceWorker registration failed:', err);
            });
    });
}

// ========== START APPLICATION ==========
window.addEventListener('DOMContentLoaded', initializeApp);