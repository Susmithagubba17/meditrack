import React, { useState, useEffect, useCallback } from 'react';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import ExportButton from '../common/ExportButton';
import PatientMedicalHistory from '../patients/PatientMedicalHistory';
import { showToast } from '../common/ToastNotifications';

const ReceptionistDashboard = () => {
  const { user } = useAuth();
  const { socket } = useSocket();
  const [appointments, setAppointments] = useState([]);
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showPatientsPanel, setShowPatientsPanel] = useState(false);
  const [showStaffForm, setShowStaffForm] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState(null);
  const [staffData, setStaffData] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    role: 'doctor',
    specialty: 'General'
  });

  const fetchAppointments = useCallback(async () => {
    try {
      const res = await api.get('/appointments');
      setAppointments(res.data.data || []);
    } catch (error) {
      console.error('Error fetching appointments:', error);
      showToast.error('Failed to load appointments');
    }
    setLoading(false);
  }, []);

  const fetchPatients = useCallback(async () => {
    try {
      const res = await api.get('/users/patients');
      setPatients(res.data.data || []);
    } catch (error) {
      console.error('Error fetching patients:', error);
    }
  }, []);

  useEffect(() => {
    fetchAppointments();
    fetchPatients();
  }, [fetchAppointments, fetchPatients]);

  useEffect(() => {
    if (!socket) return;
    const handleCreated = () => {
      showToast.success('📅 New appointment booked');
      fetchAppointments();
    };
    const handleUpdated = () => {
      fetchAppointments();
    };
    socket.on('appointment:created', handleCreated);
    socket.on('appointment:updated', handleUpdated);
    return () => {
      socket.off('appointment:created', handleCreated);
      socket.off('appointment:updated', handleUpdated);
    };
  }, [socket, fetchAppointments]);

  const handleStatusUpdate = async (id, status, successMessage) => {
    try {
      await api.put(`/appointments/${id}`, { status });
      fetchAppointments();
      showToast.success(successMessage);
    } catch (error) {
      console.error('Error updating appointment:', error);
      showToast.error(error.response?.data?.message || 'Failed to update appointment.');
    }
  };

  const handleCancel = async (id) => {
    if (window.confirm('Are you sure you want to cancel this appointment?')) {
      try {
        await api.delete(`/appointments/${id}`);
        fetchAppointments();
        showToast.success('✅ Appointment cancelled!');
      } catch (error) {
        console.error('Error cancelling appointment:', error);
        showToast.error('Failed to cancel appointment.');
      }
    }
  };

  const handleConfirmCash = async (id) => {
    try {
      await api.put(`/payments/appointments/${id}/confirm-cash`);
      fetchAppointments();
      showToast.success('✅ Cash payment confirmed at clinic!');
    } catch (error) {
      console.error('Error confirming cash payment:', error);
      showToast.error(error.response?.data?.message || 'Failed to confirm cash payment.');
    }
  };

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/users/staff', staffData);
      showToast.success(res.data.message || 'Staff account created');
      setStaffData({
        name: '',
        email: '',
        password: '',
        phone: '',
        role: 'doctor',
        specialty: 'General'
      });
      setShowStaffForm(false);
    } catch (error) {
      showToast.error(error.response?.data?.message || 'Failed to create staff account');
    }
  };

  const filteredAppointments = appointments.filter(apt =>
    apt.patientId?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    apt.doctorId?.name?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const stats = {
    total: appointments.length,
    scheduled: appointments.filter(a => a.status === 'scheduled').length,
    arrived: appointments.filter(a => a.status === 'arrived').length,
    completed: appointments.filter(a => a.status === 'completed').length,
    cancelled: appointments.filter(a => a.status === 'cancelled').length
  };

  if (loading) {
    return <div style={styles.loading}>Loading...</div>;
  }

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>📋 Welcome, {user?.name}</h2>
          <p style={styles.subtitle}>Receptionist Dashboard</p>
        </div>
        <div style={styles.stats}>
          <button
            onClick={() => setShowPatientsPanel(!showPatientsPanel)}
            style={{ ...styles.statBadge, border: 'none', cursor: 'pointer', background: '#17a2b8' }}
          >
            👤 Patients ({patients.length})
          </button>
          <button
            onClick={() => setShowStaffForm(!showStaffForm)}
            style={{ ...styles.statBadge, border: 'none', cursor: 'pointer', background: '#6f42c1' }}
          >
            {showStaffForm ? '✖ Close Staff Form' : '+ Add Doctor/Staff'}
          </button>
          <span style={styles.statBadge}>📅 Today: {new Date().toLocaleDateString()}</span>
        </div>
      </div>

      {/* Add Doctor / Receptionist Form */}
      {showStaffForm && (
        <div style={styles.panelCard}>
          <h4 style={{ marginTop: 0 }}>👥 Create Staff Account (Doctor / Receptionist)</h4>
          <form onSubmit={handleCreateStaff} style={styles.staffFormGrid}>
            <input
              type="text"
              placeholder="Full Name *"
              value={staffData.name}
              onChange={(e) => setStaffData({ ...staffData, name: e.target.value })}
              required
              style={styles.searchInput}
            />
            <input
              type="email"
              placeholder="Email *"
              value={staffData.email}
              onChange={(e) => setStaffData({ ...staffData, email: e.target.value })}
              required
              style={styles.searchInput}
            />
            <input
              type="password"
              placeholder="Password (min 6 chars) *"
              value={staffData.password}
              onChange={(e) => setStaffData({ ...staffData, password: e.target.value })}
              required
              minLength="6"
              style={styles.searchInput}
            />
            <input
              type="text"
              placeholder="Phone *"
              value={staffData.phone}
              onChange={(e) => setStaffData({ ...staffData, phone: e.target.value })}
              required
              style={styles.searchInput}
            />
            <select
              value={staffData.role}
              onChange={(e) => setStaffData({ ...staffData, role: e.target.value })}
              style={styles.searchInput}
            >
              <option value="doctor">Doctor</option>
              <option value="receptionist">Receptionist</option>
            </select>
            {staffData.role === 'doctor' && (
              <input
                type="text"
                placeholder="Specialty (e.g., Cardiologist)"
                value={staffData.specialty}
                onChange={(e) => setStaffData({ ...staffData, specialty: e.target.value })}
                style={styles.searchInput}
              />
            )}
            <button type="submit" style={{ ...styles.completeBtn, padding: '10px 16px' }}>
              Create Staff Account
            </button>
          </form>
        </div>
      )}

      {/* Patients Directory */}
      {showPatientsPanel && (
        <div style={styles.panelCard}>
          <h4 style={{ marginTop: 0 }}>👤 Registered Patients</h4>
          {patients.length === 0 ? (
            <p style={{ color: '#666' }}>No patients registered yet.</p>
          ) : (
            <div style={styles.patientListGrid}>
              {patients.map((p) => (
                <div key={p._id} style={styles.patientItem}>
                  <div>
                    <strong>{p.name}</strong>
                    <div style={{ fontSize: '13px', color: '#555' }}>{p.email}</div>
                    <div style={{ fontSize: '13px', color: '#555' }}>📞 {p.phone}</div>
                  </div>
                  <button
                    onClick={() => setSelectedPatientId(p._id)}
                    style={{ ...styles.checkInBtn, flex: 'none', background: '#17a2b8', color: 'white' }}
                  >
                    View Info
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Stats Cards */}
      <div style={styles.statsGrid}>
        <div style={styles.statCard}>
          <div style={styles.statNumber}>{stats.total}</div>
          <div style={styles.statLabel}>Total Appointments</div>
        </div>
        <div style={{...styles.statCard, borderBottom: '3px solid #17a2b8'}}>
          <div style={styles.statNumber}>{stats.scheduled}</div>
          <div style={styles.statLabel}>Scheduled</div>
        </div>
        <div style={{...styles.statCard, borderBottom: '3px solid #ffc107'}}>
          <div style={styles.statNumber}>{stats.arrived}</div>
          <div style={styles.statLabel}>Arrived</div>
        </div>
        <div style={{...styles.statCard, borderBottom: '3px solid #28a745'}}>
          <div style={styles.statNumber}>{stats.completed}</div>
          <div style={styles.statLabel}>Completed</div>
        </div>
        <div style={{...styles.statCard, borderBottom: '3px solid #dc3545'}}>
          <div style={styles.statNumber}>{stats.cancelled}</div>
          <div style={styles.statLabel}>Cancelled</div>
        </div>
      </div>

      {/* Export Section */}
      <div style={styles.exportSection}>
        <h4 style={styles.exportTitle}>📊 Export Reports</h4>
        <div style={styles.exportButtons}>
          <ExportButton type="appointments" label="Appointments" variant="primary" icon="📋" />
          <ExportButton type="prescriptions" label="Prescriptions" variant="success" icon="💊" />
          <ExportButton type="patients" label="Patients" variant="warning" icon="👤" />
        </div>
      </div>

      {/* Search Bar */}
      <div style={styles.searchContainer}>
        <input
          type="text"
          placeholder="🔍 Search by patient or doctor name..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          style={styles.searchInput}
        />
      </div>

      {/* Appointments List */}
      <h3 style={styles.sectionTitle}>All Appointments</h3>
      {filteredAppointments.length === 0 ? (
        <p style={styles.emptyState}>
          {searchTerm ? 'No appointments match your search.' : 'No appointments found.'}
        </p>
      ) : (
        <div style={styles.appointmentGrid}>
          {filteredAppointments.map((apt) => (
            <div key={apt._id} style={styles.appointmentCard}>
              <div style={styles.cardHeader}>
                <div>
                  <span style={styles.patientName}>👤 {apt.patientId?.name || 'Unknown'}</span>
                  <span style={styles.doctorName}>👨‍⚕️ {apt.doctorId?.name || 'N/A'}</span>
                </div>
                <span style={{
                  ...styles.statusBadge,
                  backgroundColor: apt.status === 'completed' ? '#d4edda' :
                                  apt.status === 'cancelled' || apt.status === 'no-show' ? '#f8d7da' :
                                  apt.status === 'arrived' ? '#fff3cd' :
                                  apt.status === 'in-progress' ? '#cce5ff' : '#d4edda',
                  color: apt.status === 'completed' ? '#155724' :
                         apt.status === 'cancelled' || apt.status === 'no-show' ? '#721c24' :
                         apt.status === 'arrived' ? '#856404' :
                         apt.status === 'in-progress' ? '#004085' : '#155724'
                }}>
                  {apt.status}
                </span>
              </div>
              <div style={styles.cardDetails}>
                <div style={styles.cardDetail}>
                  <strong>📅 Date:</strong> {new Date(apt.dateTime).toLocaleDateString()}
                </div>
                <div style={styles.cardDetail}>
                  <strong>⏰ Time:</strong> {new Date(apt.dateTime).toLocaleTimeString()}
                </div>
                <div style={styles.cardDetail}>
                  <strong>📝 Reason:</strong> {apt.reason}
                </div>
                <div style={styles.cardDetail}>
                  <strong>📞 Phone:</strong> {apt.patientId?.phone || 'N/A'}
                </div>
                <div style={styles.cardDetail}>
                  <strong>💊 Specialty:</strong> {apt.doctorId?.specialty || 'N/A'}
                </div>
                <div style={styles.cardDetail}>
                  <strong>💰 Payment:</strong> {apt.paymentStatus || 'pending'} ({apt.paymentMethod || 'card'})
                </div>
              </div>
              <div style={styles.cardActions}>
                {apt.status === 'scheduled' && (
                  <>
                    <button
                      onClick={() => handleStatusUpdate(apt._id, 'arrived', '✅ Patient checked in!')}
                      style={styles.checkInBtn}
                    >
                      📋 Check In
                    </button>
                    <button
                      onClick={() => handleStatusUpdate(apt._id, 'no-show', 'Marked as no-show')}
                      style={{ ...styles.cancelBtn, background: '#6c757d' }}
                    >
                      No-Show
                    </button>
                  </>
                )}
                {apt.status === 'arrived' && (
                  <>
                    <button
                      onClick={() => handleStatusUpdate(apt._id, 'in-progress', '✅ Appointment in progress!')}
                      style={{ ...styles.checkInBtn, background: '#17a2b8', color: 'white' }}
                    >
                      ▶️ Start
                    </button>
                    <button
                      onClick={() => handleStatusUpdate(apt._id, 'completed', '✅ Appointment completed!')}
                      style={styles.completeBtn}
                    >
                      ✅ Complete
                    </button>
                  </>
                )}
                {apt.status === 'in-progress' && (
                  <button
                    onClick={() => handleStatusUpdate(apt._id, 'completed', '✅ Appointment completed!')}
                    style={styles.completeBtn}
                  >
                    ✅ Complete
                  </button>
                )}
                {apt.paymentMethod === 'cash' && apt.paymentStatus !== 'paid' && apt.status !== 'cancelled' && (
                  <button
                    onClick={() => handleConfirmCash(apt._id)}
                    style={{ ...styles.completeBtn, background: '#198754' }}
                  >
                    💵 Confirm Cash Paid
                  </button>
                )}
                {(apt.status === 'scheduled' || apt.status === 'arrived') && (
                  <button
                    onClick={() => handleCancel(apt._id)}
                    style={styles.cancelBtn}
                  >
                    ❌ Cancel
                  </button>
                )}
                {apt.status === 'completed' && (
                  <span style={styles.completedLabel}>✅ Completed</span>
                )}
                {(apt.status === 'cancelled' || apt.status === 'no-show') && (
                  <span style={styles.cancelledLabel}>❌ {apt.status}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedPatientId && (
        <PatientMedicalHistory
          patientId={selectedPatientId}
          onClose={() => setSelectedPatientId(null)}
        />
      )}
    </div>
  );
};

const styles = {
  container: { padding: '20px', maxWidth: '1200px', margin: '0 auto' },
  loading: { display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '200px', fontSize: '18px', color: '#666' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px', flexWrap: 'wrap', gap: '12px' },
  title: { fontSize: '28px', margin: 0, color: '#333' },
  subtitle: { color: '#666', margin: '5px 0 0 0' },
  stats: { display: 'flex', gap: '10px', flexWrap: 'wrap' },
  statBadge: { background: '#1a73e8', color: 'white', padding: '8px 16px', borderRadius: '4px', fontSize: '14px', fontWeight: '600' },
  panelCard: { background: 'white', padding: '20px', borderRadius: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)', marginBottom: '20px' },
  staffFormGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' },
  patientListGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '12px' },
  patientItem: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px', background: '#f8f9fa', borderRadius: '6px' },
  statsGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '15px', marginBottom: '30px' },
  statCard: { background: 'white', padding: '20px', borderRadius: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)', textAlign: 'center', borderBottom: '3px solid #1a73e8' },
  statNumber: { fontSize: '32px', fontWeight: 'bold', color: '#1a73e8' },
  statLabel: { color: '#666', marginTop: '5px', fontSize: '14px' },
  exportSection: { background: 'white', padding: '20px', borderRadius: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)', marginBottom: '20px' },
  exportTitle: { margin: '0 0 15px 0', color: '#333' },
  exportButtons: { display: 'flex', gap: '10px', flexWrap: 'wrap' },
  searchContainer: { marginBottom: '20px' },
  searchInput: { width: '100%', padding: '12px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '15px', boxSizing: 'border-box' },
  sectionTitle: { marginBottom: '20px', color: '#333' },
  emptyState: { color: '#666', textAlign: 'center', padding: '40px', background: '#f8f9fa', borderRadius: '8px' },
  appointmentGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))', gap: '20px' },
  appointmentCard: { background: 'white', padding: '15px', borderRadius: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)', borderLeft: '4px solid #17a2b8' },
  cardHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' },
  patientName: { fontWeight: 'bold', fontSize: '16px', display: 'block' },
  doctorName: { fontSize: '14px', color: '#555', display: 'block' },
  statusBadge: { padding: '4px 8px', borderRadius: '4px', fontSize: '12px', textTransform: 'capitalize', whiteSpace: 'nowrap' },
  cardDetails: { marginBottom: '10px' },
  cardDetail: { marginBottom: '4px', fontSize: '14px', color: '#555' },
  cardActions: { display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' },
  checkInBtn: { background: '#ffc107', color: '#333', border: 'none', padding: '6px 12px', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', flex: '1', minWidth: '80px' },
  completeBtn: { background: '#28a745', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', flex: '1', minWidth: '80px' },
  cancelBtn: { background: '#dc3545', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', flex: '1', minWidth: '80px' },
  completedLabel: { background: '#d4edda', color: '#155724', padding: '6px 12px', borderRadius: '4px', fontSize: '12px', textAlign: 'center', flex: '1' },
  cancelledLabel: { background: '#f8d7da', color: '#721c24', padding: '6px 12px', borderRadius: '4px', fontSize: '12px', textAlign: 'center', flex: '1' }
};

export default ReceptionistDashboard;
