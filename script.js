// ข้อมูลสำหรับเก็บคำขอเบิกวัสดุ
let materialRequests = [];
let currentUser = null;
let currentUserType = null;
let selectedStaffName = null;
let unsubscribeRequests = null;
let localStorageWatcher = { intervalId: null, lastSerialized: null, storageHandler: null };
let firestoreRequestsCache = [];

// ข้อมูลจำนวนคงเหลือวัสดุ (ตัวอย่าง)
let inventoryData = {
    'คลิปหนีบกระดาษ': { quantity: 150, unit: 'ชิ้น' },
    'หมุด': { quantity: 200, unit: 'ชิ้น' },
    'คลิปดำ 2 ขา': { quantity: 100, unit: 'ชิ้น' },
    'หนังยาง': { quantity: 300, unit: 'ชิ้น' },
    'ลูกแม็ก': { quantity: 80, unit: 'ชิ้น' },
    'กาวแท่ง': { quantity: 45, unit: 'แท่ง' },
    'กาวน้ำ': { quantity: 30, unit: 'ขวด' },
    'สก๊อตเทป': { quantity: 120, unit: 'ม้วน' },
    'เทปกาวใส': { quantity: 90, unit: 'ม้วน' },
    'เทปปิดผนึก': { quantity: 60, unit: 'ม้วน' },
    'กรรไกร': { quantity: 25, unit: 'คู่' },
    'ปากกา': { quantity: 180, unit: 'ด้าม' },
    'ปากกาลบคำผิด': { quantity: 50, unit: 'ด้าม' },
    'ปากกาไฮต์ไลต์': { quantity: 70, unit: 'ด้าม' },
    'แฟ้ม': { quantity: 40, unit: 'เล่ม' },
    'กระดาษคาร์บอน': { quantity: 35, unit: 'แผ่น' },
    'ปากกาไวต์บอร์ด': { quantity: 20, unit: 'ด้าม' },
    'โพสต์อิท': { quantity: 85, unit: 'แพ็ค' },
    'เครื่องคิดเลข': { quantity: 15, unit: 'เครื่อง' },
    'แผ่นจดบันทึก': { quantity: 200, unit: 'แผ่น' },
    'แม็ก': { quantity: 100, unit: 'ชิ้น' },
    'ดินสอ': { quantity: 250, unit: 'ด้าม' },
    'ยางลบ': { quantity: 80, unit: 'ชิ้น' },
    'ไวท์บอร์ด': { quantity: 10, unit: 'แผ่น' },
    'กระดาษ A4': { quantity: 500, unit: 'แผ่น' },
    'หมึกปรินท์': { quantity: 12, unit: 'ตลับ' }
};

// ฟังก์ชันบันทึกข้อมูลลง Firebase
async function saveRequestToFirebase(request) {
    try {
        // ตรวจสอบว่า db มีอยู่หรือไม่
        if (typeof db === 'undefined') {
            console.log('Firebase not initialized, saving to local storage');
            // บันทึกลง localStorage แทน
            const localRequests = JSON.parse(localStorage.getItem('materialRequests') || '[]');
            request.id = 'local_' + Date.now();
            localRequests.push(request);
            localStorage.setItem('materialRequests', JSON.stringify(localRequests));
            return;
        }
        
        await db.collection('materialRequests').add(request);
        console.log('บันทึกข้อมูลเรียบร้อย');
    } catch (error) {
        console.error('เกิดข้อผิดพลาดในการบันทึกไปยัง Firebase, จะบันทึกลงเครื่องแทน:', error);
        try {
            const fallbackRequests = JSON.parse(localStorage.getItem('materialRequests') || '[]');
            request.id = request.id || ('local_' + Date.now());
            fallbackRequests.push(request);
            localStorage.setItem('materialRequests', JSON.stringify(fallbackRequests));
            console.log('บันทึกลงเครื่องเรียบร้อย (โหมดออฟไลน์)');
        } catch (lsError) {
            console.error('บันทึกลงเครื่องล้มเหลว:', lsError);
            alert('เกิดข้อผิดพลาดในการบันทึกข้อมูล');
        }
    }
}

// ฟังก์ชันโหลดข้อมูลจาก Firebase
async function loadRequestsFromFirebase() {
    console.log('Loading requests from Firebase');
    try {
        // ตรวจสอบว่า db มีอยู่หรือไม่
        if (typeof db === 'undefined') {
            console.log('Firebase not initialized, loading from local storage');
            // โหลดจาก localStorage
            const localRequests = JSON.parse(localStorage.getItem('materialRequests') || '[]');
            materialRequests = localRequests;
            console.log('Loaded from localStorage:', materialRequests.length, 'requests');
            loadRequests();
            return;
        }
        
        const snapshot = await db.collection('materialRequests').orderBy('createdAt', 'desc').get();
        materialRequests = [];
        snapshot.forEach(doc => {
            const data = doc.data();
            data.id = doc.id;
            materialRequests.push(data);
        });
        console.log('Loaded from Firebase:', materialRequests.length, 'requests');
        loadRequests();
    } catch (error) {
        console.error('เกิดข้อผิดพลาดในการโหลดข้อมูล:', error);
        // ลองโหลดจาก localStorage เป็น fallback
        try {
            const localRequests = JSON.parse(localStorage.getItem('materialRequests') || '[]');
            materialRequests = localRequests;
            console.log('Fallback loaded from localStorage:', materialRequests.length, 'requests');
            loadRequests();
        } catch (localError) {
            console.error('Error loading from localStorage:', localError);
            materialRequests = [];
            loadRequests();
        }
    }
}

// ฟังก์ชันอัพเดตสถานะใน Firebase
async function updateRequestStatus(requestId, status, rejectionReason = null) {
    try {
        // ตรวจสอบว่า db มีอยู่หรือไม่
        const isLocalId = String(requestId || '').startsWith('local_');
        if (typeof db === 'undefined' || isLocalId) {
            console.log('Firebase not initialized, updating local storage');
            // อัปเดตใน localStorage
            const localRequests = JSON.parse(localStorage.getItem('materialRequests') || '[]');
            const requestIndex = localRequests.findIndex(req => req.id === requestId);
            if (requestIndex !== -1) {
                localRequests[requestIndex].status = status;
                if (rejectionReason) {
                    localRequests[requestIndex].rejectionReason = rejectionReason;
                }
                localStorage.setItem('materialRequests', JSON.stringify(localRequests));
            }
            return;
        }
        
        const requestRef = db.collection('materialRequests').doc(requestId);
        const updateData = { status: status };
        
        if (rejectionReason) {
            updateData.rejectionReason = rejectionReason;
        }
        
        await requestRef.update(updateData);
        console.log('อัพเดตสถานะเรียบร้อย');
    } catch (error) {
        console.error('เกิดข้อผิดพลาด:', error);
        alert('เกิดข้อผิดพลาดในการอัพเดตข้อมูล');
    }
}

// ฟังก์ชันลบคำขอจาก Firebase
async function deleteRequestFromFirebase(requestId) {
    try {
        // ตรวจสอบว่า db มีอยู่หรือไม่
        const isLocalId = String(requestId || '').startsWith('local_');
        if (typeof db === 'undefined' || isLocalId) {
            console.log('Firebase not initialized, deleting from local storage');
            // ลบจาก localStorage
            const localRequests = JSON.parse(localStorage.getItem('materialRequests') || '[]');
            const filteredRequests = localRequests.filter(req => req.id !== requestId);
            localStorage.setItem('materialRequests', JSON.stringify(filteredRequests));
            return;
        }
        
        await db.collection('materialRequests').doc(requestId).delete();
        console.log('ลบข้อมูลเรียบร้อย');
    } catch (error) {
        console.error('เกิดข้อผิดพลาด:', error);
        alert('เกิดข้อผิดพลาดในการลบข้อมูล');
    }
}

// ฟังก์ชันเลือกประเภทผู้ใช้
function selectUserType(event, type) {
    console.log('Selecting user type:', type);
    currentUserType = type;
    
    // อัพเดต UI
    document.querySelectorAll('.user-type-btn').forEach(btn => {
        btn.classList.remove('selected');
    });
    if (event && event.target) {
        const btn = event.target.closest('.user-type-btn');
        if (btn) btn.classList.add('selected');
    }
    
    // แสดงฟอร์มล็อกอิน
    const loginForm = document.getElementById('loginForm');
    const adminPasswordGroup = document.getElementById('adminPasswordGroup');
    const staffSelectionGroup = document.getElementById('staffSelectionGroup');
    const usernameGroup = document.getElementById('usernameGroup');
    const facultyGroup = document.getElementById('facultyGroup');
    const emailGroup = document.getElementById('emailGroup');
    
    if (loginForm) {
        loginForm.style.display = 'block';
    }
    
    if (type === 'staff') {
        console.log('Setting up staff form');
        if (adminPasswordGroup) adminPasswordGroup.style.display = 'block';
        if (staffSelectionGroup) staffSelectionGroup.style.display = 'none';
        if (usernameGroup) usernameGroup.style.display = 'none';
        if (facultyGroup) facultyGroup.style.display = 'none';
        if (emailGroup) emailGroup.style.display = 'block';
    } else if (type === 'student') {
        console.log('Setting up student form');
        if (adminPasswordGroup) adminPasswordGroup.style.display = 'none';
        if (staffSelectionGroup) staffSelectionGroup.style.display = 'block';
        if (usernameGroup) usernameGroup.style.display = 'none';
        if (facultyGroup) facultyGroup.style.display = 'none';
        if (emailGroup) emailGroup.style.display = 'none';
    }
    
    console.log('User type setup completed:', type);
}

// ฟังก์ชันล็อกอิน
document.getElementById('loginForm').addEventListener('submit', function(e) {
    e.preventDefault();
    
    console.log('Form submitted, user type:', currentUserType);
    
    try {
        const username = document.getElementById('username').value;
        const adminPassword = document.getElementById('adminPassword').value;
        const staffSelectLogin = document.getElementById('staffSelectLogin');
        const email = document.getElementById('email').value;
        
        if (currentUserType === 'staff') {
            // ตรวจสอบข้อมูลสำหรับเจ้าหน้าที่
            if (!email.trim()) {
                alert('กรุณากรอก Email');
                return;
            }
            if (!adminPassword) {
                alert('กรุณากรอกรหัสผ่าน');
                return;
            }
            if (email !== 'nuntawun@go.buu.ac.th') {
                alert('Email ไม่ถูกต้อง');
                return;
            }
            if (adminPassword !== 'admin') {
                alert('รหัสผ่านไม่ถูกต้อง');
                return;
            }
            
            currentUser = { name: 'เจ้าหน้าที่', email: email, type: 'staff' };
            console.log('Staff login successful:', email);
            showPage('staffPage');
            
            // แสดงรายงานเดือนปัจจุบันทันที
            setTimeout(() => {
                generateMonthlyReport();
                startRealtimeSubscriptions();
                loadMaterialsTable();
                
                // แสดง Email ใน navbar
                const staffEmailElement = document.getElementById('staffEmail');
                if (staffEmailElement) {
                    staffEmailElement.textContent = email;
                }
            }, 100);
            
        } else if (currentUserType === 'student') {
            // ตรวจสอบข้อมูลสำหรับบุคลากร
            if (!staffSelectLogin || !staffSelectLogin.value) {
                alert('กรุณาเลือกบุคลากร');
                return;
            }
            
            selectedStaffName = staffSelectLogin.value;
            currentUser = { name: selectedStaffName, type: 'student', staffName: selectedStaffName };
            
            console.log('Student login successful:', selectedStaffName);
            showPage('studentPage');
            
            // รอให้หน้าแสดงผลก่อน
            setTimeout(() => {
                const studentNameElement = document.getElementById('studentName');
                if (studentNameElement) {
                    studentNameElement.textContent = selectedStaffName;
                }
                
                // อัปเดตตัวเลือกวัสดุให้แสดงจำนวนคงเหลือ
                updateMaterialOptions();
                
                // ตั้งค่าวันที่เป็นวันนี้ (เฉพาะหน้าบุคลากร)
                const requestDateElement = document.getElementById('requestDate');
                if (requestDateElement) {
                    requestDateElement.value = new Date().toISOString().split('T')[0];
                }
                
                // เริ่มการติดตามแบบ Real Time
                startRealtimeSubscriptions();
            }, 100);
            
        } else {
            alert('กรุณาเลือกประเภทผู้ใช้');
            return;
        }
        
        console.log('Login completed successfully');
        
    } catch (error) {
        console.error('Login error:', error);
        alert('เกิดข้อผิดพลาดในการเข้าสู่ระบบ: ' + error.message);
    }
});

// ฟังก์ชันแสดงหน้า
function showPage(pageId) {
    console.log('Showing page:', pageId);
    
    // ซ่อนทุกหน้า
    document.querySelectorAll('.page').forEach(page => {
        page.classList.remove('active');
    });
    
    // แสดงหน้าที่ต้องการ
    const targetPage = document.getElementById(pageId);
    if (targetPage) {
        targetPage.classList.add('active');
        console.log('Page shown successfully:', pageId);
    } else {
        console.error('Page not found:', pageId);
    }
}

// ฟังก์ชันออกจากระบบ
function logout() {
    currentUser = null;
    currentUserType = null;
    stopRealtimeSubscriptions();
    showPage('loginPage');
    
    // รีเซ็ตฟอร์ม
    document.getElementById('loginForm').reset();
    document.getElementById('loginForm').style.display = 'none';
    document.querySelectorAll('.user-type-btn').forEach(btn => {
        btn.classList.remove('selected');
    });
    
    // ซ่อนฟิลด์ทั้งหมด
    document.getElementById('emailGroup').style.display = 'none';
    document.getElementById('usernameGroup').style.display = 'none';
    document.getElementById('facultyGroup').style.display = 'none';
    document.getElementById('adminPasswordGroup').style.display = 'none';
    document.getElementById('staffSelectionGroup').style.display = 'none';
}

// ฟังก์ชันส่งคำขอเบิกวัสดุ
document.getElementById('materialRequestForm').addEventListener('submit', async function(e) {
    e.preventDefault();
    
    const material = document.getElementById('materialSelect').value;
    const quantity = parseInt(document.getElementById('quantity').value);
    const requestDate = document.getElementById('requestDate').value;
    
    // ตรวจสอบจำนวนคงเหลือ
    if (!material) {
        alert('กรุณาเลือกวัสดุ');
        return;
    }
    if (!inventoryData[material]) {
        alert('ไม่พบวัสดุที่เลือกในระบบ');
        return;
    }
    if (!quantity || quantity < 1) {
        alert('กรุณาระบุจำนวนให้ถูกต้อง');
        return;
    }
    if (inventoryData[material].quantity < quantity) {
        alert(`จำนวนคงเหลือไม่เพียงพอ\n${material} คงเหลือ: ${inventoryData[material].quantity} ${inventoryData[material].unit}\nต้องการ: ${quantity} ${inventoryData[material].unit}`);
        return;
    }
    
    const request = {
        staffName: selectedStaffName,
        material: material,
        quantity: quantity,
        requestDate: requestDate,
        requester: currentUser.name,
        status: 'pending',
        createdAt: new Date().toISOString()
    };
    
    // บันทึกลง Firebase
    await saveRequestToFirebase(request);
    
    // รีเซ็ตฟอร์ม
    document.getElementById('materialRequestForm').reset();
    document.getElementById('requestDate').value = new Date().toISOString().split('T')[0];
    
    // แสดงหน้าสำเร็จ
    showSuccessPage();
    
    // โหลดรายการใหม่
    loadRequestsFromFirebase();
    
    // อัปเดตรายงานทันที (Real Time) สำหรับเจ้าหน้าที่
    if (currentUserType === 'staff') {
        generateMonthlyReport();
    }
});

// ฟังก์ชันแสดงหน้าสำเร็จ
function showSuccessPage() {
    document.getElementById('successPage').style.display = 'flex';
}

function hideSuccessPage() {
    document.getElementById('successPage').style.display = 'none';
}

// ฟังก์ชันโหลดรายการคำขอ
function loadRequests() {
    if (currentUserType === 'student') {
        loadStudentRequests();
    } else {
        loadStaffRequests();
    }
}

// ฟังก์ชันโหลดรายการสำหรับนิสิต
function loadStudentRequests() {
    const pendingRequests = document.getElementById('pendingRequests');
    const userRequests = materialRequests.filter(req => req.requester === currentUser.name);
    
    if (userRequests.length === 0) {
        pendingRequests.innerHTML = '<p style="text-align: center; color: #666;">ไม่มีรายการรออนุมัติ</p>';
        return;
    }
    
    pendingRequests.innerHTML = userRequests.map(request => `
        <div class="request-item">
            <div class="request-info">
                <h4>${request.material}</h4>
                <p><strong>บุคลากร:</strong> ${request.staffName || 'ไม่ระบุ'}</p>
                <p><strong>จำนวน:</strong> ${request.quantity}</p>
                <p><strong>วันที่ขอเบิก:</strong> ${formatDate(request.requestDate)}</p>
                <p><strong>สถานะ:</strong> 
                    <span style="color: ${getStatusColor(request.status)}">${getStatusText(request.status)}</span>
                </p>
                ${request.rejectionReason ? `<p><strong>หมายเหตุ:</strong> ${request.rejectionReason}</p>` : ''}
            </div>
            <div class="request-actions">
                ${request.status === 'pending' ? 
                    `<button class="btn btn-danger" onclick="cancelRequest('${request.id}')">
                        <i class="fas fa-times"></i> ยกเลิก
                    </button>` : 
                    request.status === 'rejected' ? 
                    `<button class="btn btn-warning" onclick="contactStaff('${request.rejectionReason}')">
                        <i class="fas fa-phone"></i> ติดต่อเจ้าหน้าที่
                    </button>` : 
                    ''
                }
            </div>
        </div>
    `).join('');
}

// ฟังก์ชันโหลดรายการสำหรับเจ้าหน้าที่
function loadStaffRequests() {
    const staffRequestsList = document.getElementById('staffRequestsList');
    const deleteAllBtn = document.getElementById('deleteAllBtn');
    
    if (materialRequests.length === 0) {
        staffRequestsList.innerHTML = '<p style="text-align: center; color: #666;">ไม่มีรายการขอเบิกวัสดุ</p>';
        if (deleteAllBtn) deleteAllBtn.style.display = 'none';
        return;
    }
    
    // แสดงปุ่มลบรายการทั้งหมด
    if (deleteAllBtn) deleteAllBtn.style.display = 'inline-block';
    
    staffRequestsList.innerHTML = materialRequests.map(request => `
        <div class="staff-request-item">
            <div class="staff-request-header">
                <div class="staff-request-info">
                    <h4>${request.material}</h4>
                    <p><strong>บุคลากร:</strong> ${request.staffName || 'ไม่ระบุ'}</p>
                    <p><strong>ผู้ขอเบิก:</strong> ${request.requester}</p>
                    <p><strong>จำนวน:</strong> ${request.quantity}</p>
                    <p><strong>วันที่ขอเบิก:</strong> ${formatDate(request.requestDate)}</p>
                    <p><strong>สถานะ:</strong> 
                        <span style="color: ${getStatusColor(request.status)}">${getStatusText(request.status)}</span>
                    </p>
                </div>
                <div class="staff-request-actions">
                    ${request.status === 'pending' ? `
                        <button class="btn btn-success" onclick="approveRequest('${request.id}')">
                            <i class="fas fa-check"></i> อนุมัติ
                        </button>
                        <button class="btn btn-danger" onclick="rejectRequest('${request.id}')">
                            <i class="fas fa-times"></i> ไม่อนุมัติ
                        </button>
                    ` : ''}
                    <button class="btn btn-warning btn-sm" onclick="deleteSingleRequest('${request.id}')" title="ลบรายการนี้">
                        <i class="fas fa-trash"></i> ลบ
                    </button>
                </div>
            </div>
        </div>
    `).join('');
}

// ฟังก์ชันยกเลิกคำขอ
async function cancelRequest(requestId) {
    if (confirm('คุณต้องการยกเลิกคำขอนี้หรือไม่?')) {
        await deleteRequestFromFirebase(requestId);
        materialRequests = materialRequests.filter(req => req.id !== requestId);
        loadRequests();
        
        // อัปเดตรายงานทันที (Real Time)
        if (currentUserType === 'staff') {
            generateMonthlyReport();
        }
    }
}

// ฟังก์ชันอนุมัติคำขอ
async function approveRequest(requestId) {
    const request = materialRequests.find(req => req.id === requestId);
    if (request) {
        // ลดจำนวนคงเหลือ
        inventoryData[request.material].quantity -= request.quantity;
        
        // อัปเดตสถานะ
        await updateRequestStatus(requestId, 'approved');
        request.status = 'approved';
        
        // อัปเดตการแสดงผล
        updateMaterialOptions();
        loadRequests();
        loadMaterialsTable();
        
        // อัปเดตรายงานทันที (Real Time)
        if (currentUserType === 'staff') {
            generateMonthlyReport();
        }
        
        alert('อนุมัติคำขอเบิกวัสดุเรียบร้อยแล้ว');
    }
}

// ฟังก์ชันไม่อนุมัติคำขอ
async function rejectRequest(requestId) {
    const reason = prompt('กรุณาระบุหมายเหตุ:');
    if (reason) {
        await updateRequestStatus(requestId, 'rejected', reason);
        const request = materialRequests.find(req => req.id === requestId);
        if (request) {
            request.status = 'rejected';
            request.rejectionReason = reason;
        }
        loadRequests();
        
        // อัปเดตรายงานทันที (Real Time)
        if (currentUserType === 'staff') {
            generateMonthlyReport();
        }
        
        alert('บันทึกหมายเหตุและไม่อนุมัติคำขอเรียบร้อย');
    }
}

// ฟังก์ชันลบรายการเดียว
async function deleteSingleRequest(requestId) {
    const request = materialRequests.find(req => req.id === requestId);
    if (!request) return;
    
    const confirmMessage = `คุณต้องการลบรายการนี้หรือไม่?\n\nรายละเอียด:\n- วัสดุ: ${request.material}\n- จำนวน: ${request.quantity}\n- ผู้ขอเบิก: ${request.requester}\n- สถานะ: ${getStatusText(request.status)}\n\nการกระทำนี้ไม่สามารถย้อนกลับได้!`;
    
    if (confirm(confirmMessage)) {
        await deleteRequestFromFirebase(requestId);
        materialRequests = materialRequests.filter(req => req.id !== requestId);
        loadRequests();
        
        // อัปเดตรายงานทันที (Real Time)
        if (currentUserType === 'staff') {
            generateMonthlyReport();
        }
        
        alert('ลบรายการเรียบร้อยแล้ว');
    }
}

// ฟังก์ชันลบรายการทั้งหมด
async function deleteAllRequests() {
    if (materialRequests.length === 0) {
        alert('ไม่มีรายการให้ลบ');
        return;
    }
    
    const totalRequests = materialRequests.length;
    const pendingCount = materialRequests.filter(req => req.status === 'pending').length;
    const approvedCount = materialRequests.filter(req => req.status === 'approved').length;
    const rejectedCount = materialRequests.filter(req => req.status === 'rejected').length;
    
    const confirmMessage = `คุณต้องการลบรายการทั้งหมดหรือไม่?\n\nสรุป:\n- จำนวนทั้งหมด: ${totalRequests} รายการ\n- รออนุมัติ: ${pendingCount} รายการ\n- อนุมัติแล้ว: ${approvedCount} รายการ\n- ไม่อนุมัติ: ${rejectedCount} รายการ\n\nการกระทำนี้ไม่สามารถย้อนกลับได้!`;
    
    if (confirm(confirmMessage)) {
        try {
            // ลบจาก Firebase หรือ localStorage ทีละรายการ
            for (const request of materialRequests) {
                await deleteRequestFromFirebase(request.id);
            }
            
            // ล้าง array
            materialRequests = [];
            
            // อัปเดต localStorage หากใช้ localStorage
            if (typeof db === 'undefined') {
                localStorage.setItem('materialRequests', JSON.stringify(materialRequests));
            }
            
            // อัปเดตการแสดงผล
            loadRequests();
            
            // อัปเดตรายงานทันที (Real Time)
            if (currentUserType === 'staff') {
                generateMonthlyReport();
            }
            
            alert(`ลบรายการทั้งหมด ${totalRequests} รายการเรียบร้อยแล้ว`);
        } catch (error) {
            console.error('เกิดข้อผิดพลาด:', error);
            alert('เกิดข้อผิดพลาดในการลบรายการ');
        }
    }
}

// ฟังก์ชันติดต่อเจ้าหน้าที่
function contactStaff(rejectionReason) {
    document.getElementById('rejectionReason').textContent = rejectionReason;
    document.getElementById('contactPage').style.display = 'flex';
}

function hideContactPage() {
    document.getElementById('contactPage').style.display = 'none';
}

// ฟังก์ชันช่วยเหลือ
function getStatusColor(status) {
    switch(status) {
        case 'pending': return '#ffa502';
        case 'approved': return '#2ed573';
        case 'rejected': return '#ff4757';
        default: return '#666';
    }
}

function getStatusText(status) {
    switch(status) {
        case 'pending': return 'รออนุมัติ';
        case 'approved': return 'อนุมัติแล้ว';
        case 'rejected': return 'ไม่อนุมัติ';
        default: return 'ไม่ทราบสถานะ';
    }
}

function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString('th-TH');
}

// ฟังก์ชันอัปเดตตัวเลือกวัสดุให้แสดงจำนวนคงเหลือ
function updateMaterialOptions() {
    console.log('Updating material options');
    const materialSelect = document.getElementById('materialSelect');
    if (!materialSelect) {
        console.error('Material select element not found');
        return;
    }
    
    // เก็บตัวเลือกเดิม
    const currentValue = materialSelect.value;
    
    // อัปเดตตัวเลือกให้แสดงจำนวนคงเหลือ
    materialSelect.innerHTML = '<option value="">-- เลือกวัสดุ --</option>' + 
        Object.entries(inventoryData).map(([material, data]) => {
            let statusText = '';
            if (data.quantity < 20) {
                statusText = ' (น้อย)';
            } else if (data.quantity < 50) {
                statusText = ' (ปานกลาง)';
            }
            return `<option value="${material}">${material} - คงเหลือ ${data.quantity} ${data.unit}${statusText}</option>`;
        }).join('');
    
    // คืนค่าที่เลือกเดิม
    materialSelect.value = currentValue;
    console.log('Material options updated successfully');
}

// ฟังก์ชันสร้างรายงานรายเดือน
function generateMonthlyReport() {
    const monthSelect = document.getElementById('monthSelect');
    const selectedMonth = monthSelect.value;
    const monthlyReport = document.getElementById('monthlyReport');
    
    // กรองข้อมูลตามเดือนที่เลือก (ไม่สนใจปี)
    const monthlyRequests = materialRequests.filter(request => {
        const requestDate = new Date(request.createdAt);
        const requestMonth = String(requestDate.getMonth() + 1).padStart(2, '0');
        return requestMonth === selectedMonth;
    });
    
    // นับจำนวนตามวัสดุ
    const materialCount = {};
    const staffCount = {};
    let totalRequests = monthlyRequests.length;
    let approvedRequests = 0;
    
    monthlyRequests.forEach(request => {
        // นับวัสดุ
        if (!materialCount[request.material]) {
            materialCount[request.material] = { count: 0, quantity: 0 };
        }
        materialCount[request.material].count++;
        materialCount[request.material].quantity += request.quantity;
        
        // นับบุคลากร (แสดงเฉพาะที่มีข้อมูล)
        if (request.staffName) {
            if (!staffCount[request.staffName]) {
                staffCount[request.staffName] = { count: 0, quantity: 0 };
            }
            staffCount[request.staffName].count++;
            staffCount[request.staffName].quantity += request.quantity;
        }
        
        if (request.status === 'approved') approvedRequests++;
    });
    
    // แสดงรายงาน
    const monthNames = {
        '01': 'มกราคม', '02': 'กุมภาพันธ์', '03': 'มีนาคม',
        '04': 'เมษายน', '05': 'พฤษภาคม', '06': 'มิถุนายน',
        '07': 'กรกฎาคม', '08': 'สิงหาคม', '09': 'กันยายน',
        '10': 'ตุลาคม', '11': 'พฤศจิกายน', '12': 'ธันวาคม'
    };
    
    if (totalRequests === 0) {
        monthlyReport.innerHTML = `
            <div class="summary">
                <h4>สรุปรายงานเดือน${monthNames[selectedMonth]}</h4>
                <p style="text-align: center; color: #666; margin: 20px 0;">ไม่มีข้อมูลการเบิกวัสดุในเดือนนี้</p>
            </div>
        `;
        return;
    }
    
    monthlyReport.innerHTML = `
        <div class="summary">
            <h4>สรุปรายงานเดือน${monthNames[selectedMonth]}</h4>
            <p><strong>จำนวนคำขอทั้งหมด:</strong> ${totalRequests} คำขอ</p>
            <p><strong>จำนวนคำขอที่อนุมัติ:</strong> ${approvedRequests} คำขอ</p>
            <p><strong>จำนวนวัสดุที่เบิก:</strong> ${Object.keys(materialCount).length} ชนิด</p>
            <p><strong>จำนวนบุคลากรที่เบิก:</strong> ${Object.keys(staffCount).length} คน</p>
        </div>
        
        <h4>สรุปตามวัสดุ</h4>
        <table>
            <thead>
                <tr>
                    <th>วัสดุ</th>
                    <th>จำนวนครั้งที่เบิก</th>
                    <th>จำนวนรวม</th>
                </tr>
            </thead>
            <tbody>
                ${Object.entries(materialCount).map(([material, data]) => `
                    <tr>
                        <td>${material}</td>
                        <td>${data.count} ครั้ง</td>
                        <td>${data.quantity} ชิ้น</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
        
        <h4>สรุปตามบุคลากร</h4>
        <table>
            <thead>
                <tr>
                    <th>บุคลากร</th>
                    <th>จำนวนครั้งที่เบิก</th>
                    <th>จำนวนรวม</th>
                </tr>
            </thead>
            <tbody>
                ${Object.entries(staffCount).map(([staff, data]) => `
                    <tr>
                        <td>${staff}</td>
                        <td>${data.count} ครั้ง</td>
                        <td>${data.quantity} ชิ้น</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

// ฟังก์ชันล้างข้อมูลรายเดือน
async function clearMonthlyData() {
    const monthSelect = document.getElementById('monthSelect');
    const selectedMonth = monthSelect.value;
    
    const monthNames = {
        '01': 'มกราคม', '02': 'กุมภาพันธ์', '03': 'มีนาคม',
        '04': 'เมษายน', '05': 'พฤษภาคม', '06': 'มิถุนายน',
        '07': 'กรกฎาคม', '08': 'สิงหาคม', '09': 'กันยายน',
        '10': 'ตุลาคม', '11': 'พฤศจิกายน', '12': 'ธันวาคม'
    };
    
    if (!confirm(`คุณต้องการล้างข้อมูลรายเดือน${monthNames[selectedMonth]} หรือไม่?\nการกระทำนี้ไม่สามารถย้อนกลับได้`)) {
        return;
    }
    
    try {
        // กรองข้อมูลที่จะลบ (ไม่สนใจปี)
        const requestsToDelete = materialRequests.filter(request => {
            const requestDate = new Date(request.createdAt);
            const requestMonth = String(requestDate.getMonth() + 1).padStart(2, '0');
            return requestMonth === selectedMonth;
        });
        
        // ลบจาก Firebase หรือ localStorage
        for (const request of requestsToDelete) {
            await deleteRequestFromFirebase(request.id);
        }
        
        // ลบจาก array
        materialRequests = materialRequests.filter(request => {
            const requestDate = new Date(request.createdAt);
            const requestMonth = String(requestDate.getMonth() + 1).padStart(2, '0');
            return requestMonth !== selectedMonth;
        });
        
        // อัปเดต localStorage หากใช้ localStorage
        if (typeof db === 'undefined') {
            localStorage.setItem('materialRequests', JSON.stringify(materialRequests));
        }
        
        // อัปเดตการแสดงผล
        loadRequests();
        
        // อัปเดตรายงานทันที (Real Time)
        generateMonthlyReport();
        
        alert('ล้างข้อมูลรายเดือนเรียบร้อยแล้ว');
    } catch (error) {
        console.error('เกิดข้อผิดพลาด:', error);
        alert('เกิดข้อผิดพลาดในการล้างข้อมูล');
    }
}

// ฟังก์ชันสำหรับการจัดการวัสดุ
function loadMaterialsTable() {
    const materialsTableBody = document.getElementById('materialsTableBody');
    if (!materialsTableBody) return;
    
    materialsTableBody.innerHTML = Object.entries(inventoryData).map(([material, data]) => `
        <tr>
            <td>${material}</td>
            <td>${data.unit}</td>
            <td>${data.quantity}</td>
            <td class="material-controls">
                <div class="control-group">
                    <input type="number" id="quantity_${material.replace(/\s+/g, '_')}" min="1" value="1" class="quantity-input">
                    <div class="button-group">
                        <button onclick="addMaterialQuantity('${material}')" class="btn btn-success btn-sm">
                            <i class="fas fa-plus"></i> เพิ่ม
                        </button>
                        <button onclick="removeMaterialQuantity('${material}')" class="btn btn-warning btn-sm">
                            <i class="fas fa-minus"></i> ลบ
                        </button>
                        <button onclick="setMaterialQuantity('${material}')" class="btn btn-info btn-sm">
                            <i class="fas fa-equals"></i> ตั้งค่า
                        </button>
                    </div>
                </div>
            </td>
            <td class="delete-material-cell">
                <button onclick="deleteMaterial('${material}')" class="btn btn-danger btn-sm delete-btn">
                    <i class="fas fa-trash"></i> ลบวัสดุ
                </button>
            </td>
        </tr>
    `).join('');
}

// ฟังก์ชันเพิ่มวัสดุใหม่
function addNewMaterial() {
    const name = document.getElementById('newMaterialName').value.trim();
    const unit = document.getElementById('newMaterialUnit').value.trim();
    const quantity = parseInt(document.getElementById('newMaterialQuantity').value) || 0;
    
    if (!name) {
        alert('กรุณากรอกชื่อวัสดุ');
        return;
    }
    
    if (!unit) {
        alert('กรุณากรอกหน่วย');
        return;
    }
    
    if (inventoryData[name]) {
        alert('วัสดุนี้มีอยู่แล้ว');
        return;
    }
    
    // เพิ่มวัสดุใหม่
    inventoryData[name] = { quantity: quantity, unit: unit };
    
    // รีเซ็ตฟอร์ม
    document.getElementById('newMaterialName').value = '';
    document.getElementById('newMaterialUnit').value = '';
    document.getElementById('newMaterialQuantity').value = '0';
    
    // อัปเดตการแสดงผล
    loadMaterialsTable();
    updateMaterialOptions();
    
    // บันทึกข้อมูล
    saveInventoryData();
    
    alert(`เพิ่มวัสดุ "${name}" เรียบร้อยแล้ว`);
}

// ฟังก์ชันเพิ่มจำนวนวัสดุ
function addMaterialQuantity(material) {
    const inputId = `quantity_${material.replace(/\s+/g, '_')}`;
    const input = document.getElementById(inputId);
    const addAmount = parseInt(input.value) || 1;
    
    inventoryData[material].quantity += addAmount;
    
    // อัปเดตการแสดงผล
    loadMaterialsTable();
    updateMaterialOptions();
    
    // บันทึกข้อมูล
    saveInventoryData();
    
    alert(`เพิ่ม ${addAmount} ${inventoryData[material].unit} ให้กับ ${material} เรียบร้อยแล้ว\nคงเหลือ: ${inventoryData[material].quantity} ${inventoryData[material].unit}`);
}

// ฟังก์ชันลบจำนวนวัสดุ
function removeMaterialQuantity(material) {
    const inputId = `quantity_${material.replace(/\s+/g, '_')}`;
    const input = document.getElementById(inputId);
    const removeAmount = parseInt(input.value) || 1;
    
    if (inventoryData[material].quantity < removeAmount) {
        if (confirm(`จำนวนที่ต้องการลบ (${removeAmount}) มากกว่าคงเหลือ (${inventoryData[material].quantity})\nต้องการตั้งค่าคงเหลือเป็น 0 หรือไม่?`)) {
            inventoryData[material].quantity = 0;
        } else {
            return;
        }
    } else {
        inventoryData[material].quantity -= removeAmount;
    }
    
    // อัปเดตการแสดงผล
    loadMaterialsTable();
    updateMaterialOptions();
    
    // บันทึกข้อมูล
    saveInventoryData();
    
    alert(`ลบ ${removeAmount} ${inventoryData[material].unit} จาก ${material} เรียบร้อยแล้ว\nคงเหลือ: ${inventoryData[material].quantity} ${inventoryData[material].unit}`);
}

// ฟังก์ชันตั้งค่าจำนวนวัสดุ
function setMaterialQuantity(material) {
    const inputId = `quantity_${material.replace(/\s+/g, '_')}`;
    const input = document.getElementById(inputId);
    const newQuantity = parseInt(input.value) || 0;
    
    if (newQuantity < 0) {
        alert('จำนวนไม่สามารถติดลบได้');
        return;
    }
    
    inventoryData[material].quantity = newQuantity;
    
    // อัปเดตการแสดงผล
    loadMaterialsTable();
    updateMaterialOptions();
    
    // บันทึกข้อมูล
    saveInventoryData();
    
    alert(`ตั้งค่าคงเหลือของ ${material} เป็น ${newQuantity} ${inventoryData[material].unit} เรียบร้อยแล้ว`);
}

// ฟังก์ชันลบวัสดุออกจากระบบ
function deleteMaterial(material) {
    // ตรวจสอบว่าวัสดุนี้มีการขอเบิกหรือไม่
    const hasRequests = materialRequests.some(request => 
        request.material === material && request.status !== 'rejected'
    );
    
    if (hasRequests) {
        alert(`ไม่สามารถลบวัสดุ "${material}" ได้\nเนื่องจากมีคำขอเบิกวัสดุที่ยังไม่ได้รับการอนุมัติหรือถูกปฏิเสธ\nกรุณาดำเนินการกับคำขอเหล่านั้นก่อน`);
        return;
    }
    
    const confirmMessage = `คุณต้องการลบวัสดุ "${material}" ออกจากระบบหรือไม่?\n\nข้อมูลที่จะถูกลบ:\n- ชื่อวัสดุ: ${material}\n- หน่วย: ${inventoryData[material].unit}\n- จำนวนคงเหลือ: ${inventoryData[material].quantity}\n\nการกระทำนี้ไม่สามารถย้อนกลับได้!`;
    
    if (confirm(confirmMessage)) {
        // ลบวัสดุออกจาก inventoryData
        delete inventoryData[material];
        
        // อัปเดตการแสดงผล
        loadMaterialsTable();
        updateMaterialOptions();
        
        // บันทึกข้อมูล
        saveInventoryData();
        
        alert(`ลบวัสดุ "${material}" ออกจากระบบเรียบร้อยแล้ว`);
    }
}

// ฟังก์ชันบันทึกข้อมูลวัสดุ
function saveInventoryData() {
    try {
        // บันทึกลง localStorage
        localStorage.setItem('inventoryData', JSON.stringify(inventoryData));
        
        // บันทึกลง Firebase (หากมี)
        if (typeof db !== 'undefined') {
            db.collection('inventory').doc('materials').set(inventoryData)
                .then(() => console.log('บันทึกข้อมูลวัสดุลง Firebase เรียบร้อย'))
                .catch(error => console.error('เกิดข้อผิดพลาดในการบันทึกข้อมูลวัสดุ:', error));
        }
    } catch (error) {
        console.error('เกิดข้อผิดพลาดในการบันทึกข้อมูลวัสดุ:', error);
    }
}

// ฟังก์ชันโหลดข้อมูลวัสดุ
function loadInventoryData() {
    try {
        // โหลดจาก localStorage
        const savedData = localStorage.getItem('inventoryData');
        if (savedData) {
            const parsedData = JSON.parse(savedData);
            // รวมข้อมูลที่บันทึกกับข้อมูลเริ่มต้น
            Object.keys(parsedData).forEach(key => {
                inventoryData[key] = parsedData[key];
            });
        }
        
        // โหลดจาก Firebase (หากมี)
        if (typeof db !== 'undefined') {
            db.collection('inventory').doc('materials').get()
                .then(doc => {
                    if (doc.exists) {
                        const firebaseData = doc.data();
                        Object.keys(firebaseData).forEach(key => {
                            inventoryData[key] = firebaseData[key];
                        });
                        // อัปเดตการแสดงผล
                        if (currentUserType === 'staff') {
                            loadMaterialsTable();
                        }
                        updateMaterialOptions();
                    }
                })
                .catch(error => console.error('เกิดข้อผิดพลาดในการโหลดข้อมูลวัสดุจาก Firebase:', error));
        }
    } catch (error) {
        console.error('เกิดข้อผิดพลาดในการโหลดข้อมูลวัสดุ:', error);
    }
}

// เริ่มต้นแอป
document.addEventListener('DOMContentLoaded', function() {
    // ตั้งค่าวันที่เป็นวันนี้
    document.getElementById('requestDate').value = new Date().toISOString().split('T')[0];
    
    // โหลดข้อมูลวัสดุ
    loadInventoryData();
    // เตรียมค่า watcher เริ่มต้น
    localStorageWatcher.lastSerialized = localStorage.getItem('materialRequests') || '[]';
});

// เริ่มการติดตามแบบ Real Time
function startRealtimeSubscriptions() {
    try {
        // ยกเลิกเก่าก่อน
        stopRealtimeSubscriptions();
        
        if (typeof db !== 'undefined') {
            // Firestore real-time
            unsubscribeRequests = db.collection('materialRequests')
                .orderBy('createdAt', 'desc')
                .onSnapshot(snapshot => {
                    firestoreRequestsCache = [];
                    snapshot.forEach(doc => {
                        const data = doc.data();
                        data.id = doc.id;
                        firestoreRequestsCache.push(data);
                    });
                    // รวมข้อมูลกับ localStorage เพื่อให้เห็นคำขอทุกแบบ
                    try {
                        const localList = JSON.parse(localStorage.getItem('materialRequests') || '[]');
                        const firebaseIds = new Set(firestoreRequestsCache.map(r => r.id));
                        const merged = [...firestoreRequestsCache, ...localList.filter(r => !firebaseIds.has(r.id))];
                        materialRequests = merged;
                    } catch {
                        materialRequests = [...firestoreRequestsCache];
                    }
                    loadRequests();
                    if (currentUserType === 'staff') {
                        generateMonthlyReport();
                    }
                }, error => {
                    console.error('Firestore realtime error:', error);
                    // ใช้ fallback แบบ local ทันที
                    try { if (unsubscribeRequests) { unsubscribeRequests(); } } catch {}
                    unsubscribeRequests = null;
                    startLocalRealtimeFallback();
                });
        } else {
            // Fallback: localStorage storage event + polling
            startLocalRealtimeFallback();
        }
    } catch (err) {
        console.error('startRealtimeSubscriptions error:', err);
    }
}

function startLocalRealtimeFallback() {
    // ปรับใช้ watcher แบบ localStorage
    try {
        // เริ่มฟัง storage event
        localStorageWatcher.storageHandler = function(e) {
            if (e.key === 'materialRequests') {
                try {
                    const data = JSON.parse(e.newValue || '[]');
                    // ผสานกับ firestore cache หากมี
                    if (firestoreRequestsCache.length > 0) {
                        const firebaseIds = new Set(firestoreRequestsCache.map(r => r.id));
                        materialRequests = [...firestoreRequestsCache, ...data.filter(r => !firebaseIds.has(r.id))];
                    } else {
                        materialRequests = data;
                    }
                    loadRequests();
                    if (currentUserType === 'staff') {
                        generateMonthlyReport();
                    }
                } catch (err) {
                    console.error('storage event parse error:', err);
                }
            }
        };
        window.addEventListener('storage', localStorageWatcher.storageHandler);
        // โพลเพื่อจับการเปลี่ยนแปลงในแท็บเดียวกัน
        localStorageWatcher.intervalId = setInterval(() => {
            const nowSerialized = localStorage.getItem('materialRequests') || '[]';
            if (nowSerialized !== localStorageWatcher.lastSerialized) {
                localStorageWatcher.lastSerialized = nowSerialized;
                try {
                    const localOnly = JSON.parse(nowSerialized);
                    if (firestoreRequestsCache.length > 0) {
                        const firebaseIds = new Set(firestoreRequestsCache.map(r => r.id));
                        materialRequests = [...firestoreRequestsCache, ...localOnly.filter(r => !firebaseIds.has(r.id))];
                    } else {
                        materialRequests = localOnly;
                    }
                    loadRequests();
                    if (currentUserType === 'staff') {
                        generateMonthlyReport();
                    }
                } catch {}
            }
        }, 1000);
        // โหลดครั้งแรก
        try {
            const initial = JSON.parse(localStorage.getItem('materialRequests') || '[]');
            if (firestoreRequestsCache.length > 0) {
                const firebaseIds = new Set(firestoreRequestsCache.map(r => r.id));
                materialRequests = [...firestoreRequestsCache, ...initial.filter(r => !firebaseIds.has(r.id))];
            } else {
                materialRequests = initial;
            }
        } catch { materialRequests = []; }
        loadRequests();
    } catch (err) {
        console.error('startLocalRealtimeFallback error:', err);
    }
}

// หยุดการติดตามแบบ Real Time
function stopRealtimeSubscriptions() {
    try {
        if (unsubscribeRequests) {
            unsubscribeRequests();
            unsubscribeRequests = null;
        }
        if (localStorageWatcher.intervalId) {
            clearInterval(localStorageWatcher.intervalId);
            localStorageWatcher.intervalId = null;
        }
        if (localStorageWatcher.storageHandler) {
            window.removeEventListener('storage', localStorageWatcher.storageHandler);
            localStorageWatcher.storageHandler = null;
        }
    } catch (err) {
        console.error('stopRealtimeSubscriptions error:', err);
    }
}