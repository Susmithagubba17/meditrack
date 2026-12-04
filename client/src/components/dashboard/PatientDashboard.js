import React, { useState, useEffect, useCallback } from 'react';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import VideoCall from '../video/VideoCall';
import PaymentModal from '../payments/PaymentModal';
import PatientMedicalHistory from '../patients/PatientMedicalHistory';
import { showToast } from '../common/ToastNotifications';

const PatientDashboard = () => {
  const { user } = useAuth();
  const { socket } = useSocket();
  const [appointments, setAppointments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [prescriptions, setPrescriptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showBookForm, setShowBookForm] = useState(false);
  const [showMedicalHistory, setShowMedicalHistory] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [formData, setFormData] = useState({
    doctorId: '',
    dateTime: '',
    reason: ''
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

  const fetchDoctors = useCallback(async () => {
    try {
      const res = await api.get('/users/doctors');
      setDoctors(res.data.data || []);
    } catch (error) {
      console.error('Error fetching doctors:', error);
    }
  }, []);

  const fetchPrescriptions = useCallback(async () => {
    try {
      const res = await api.get('/prescriptions');
      setPrescriptions(res.data.data || []);
    } catch (error) {
      console.error('Error fetching prescriptions:', error);
    }
  }, []);

  useEffect(() => {
    fetchAppointments();
    fetchDoctors();
    fetchPrescriptions();
  }, [fetchAppointments, fetchDoctors, fetchPrescriptions]);

  useEffect(() => {
    if (!socket) return;
    const handleAppointmentUpdate = (updated) => {
      showToast.success(`📅 Appointment status updated: ${updated.status}`);
      fetchAppointments();
    };
    const handleAppointmentCreated = () => {
      fetchAppointments();
    };
    const handleRefillUpdated = (updated) => {
      showToast.success(`💊 Refill request ${updated.status}`);
      fetchPrescriptions();
    };
    socket.on('appointment:updated', handleAppointmentUpdate);
    socket.on('appointment:created', handleAppointmentCreated);
    socket.on('refill:updated', handleRefillUpdated);
    return () => {
      socket.off('appointment:updated', handleAppointmentUpdate);
      socket.off('appointment:created', handleAppointmentCreated);
      socket.off('refill:updated', handleRefillUpdated);
    };
  }, [socket, fetchAppointments, fetchPrescriptions]);

  const handleBookAppointment = async (e) => {
    e.preventDefault();
    const loadingToast = showToast.loading('Booking appointment...');
    try {
      await api.post('/appointments', {
        doctorId: formData.doctorId,
        dateTime: new Date(formData.dateTime).toISOString(),
        reason: formData.reason
      });

      showToast.dismiss(loadingToast);
      setShowBookForm(false);
      setFormData({ doctorId: '', dateTime: '', reason: '' });
      fetchAppointments();
      showToast.success('✅ Appointment booked successfully!');
    } catch (error) {
      showToast.dismiss(loadingToast);
      showToast.error(error.response?.data?.message || 'Failed to book appointment');
    }
  };

  const handleCancelAppointment = async (id) => {
    if (window.confirm('Are you sure you want to cancel this appointment?')) {
      try {
        await api.delete(`/appointments/${id}`);
        fetchAppointments();
        showToast.success('✅ Appointment cancelled!');
      } catch (error) {
        console.error('Error cancelling appointment:', error);
        showToast.error('Failed to cancel appointment');
      }
    }
  };

  const downloadPrescriptionPDF = async (prescriptionId, prescriptionNumber) => {
    const loadingToast = showToast.loading('Generating PDF...');
    try {
      const response = await api.get(`/export/prescription/${prescriptionId}/pdf`, {
        responseType: 'blob'
      });
      showToast.dismiss(loadingToast);
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `prescription_${prescriptionNumber || prescriptionId}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      showToast.success('📄 Prescription PDF downloaded!');
    } catch (error) {
      showToast.dismiss(loadingToast);
      showToast.error('Failed to download PDF');
    }
  };

  const handlePayment = (appointment) => {
    setSelectedAppointment(appointment);
    setShowPaymentModal(true);
  };

  const handlePaymentSuccess = () => {
    fetchAppointments();
  };

  const stats = {
    total: appointments.length,
    scheduled: appointments.filter(a => a.status === 'scheduled').length,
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
          <h2 style={styles.title}>Welcome, {user?.name} 👋</h2>
          <p style={styles.subtitle}>Patient Dashboard</p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            onClick={() => setShowMedicalHistory(true)}
            style={{ ...styles.bookBtn, background: '#17a2b8' }}
          >
            📋 My Medical History
          </button>
          <button 
            onClick={() => setShowBookForm(!showBookForm)} 
            style={styles.bookBtn}
          >
            {showBookForm ? '✖ Cancel' : '+ Book Appointment'}
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div style={styles.statsGrid}>
        <div style={styles.statCard}>
          <div style={styles.statNumber}>{stats.total}</div>
          <div style={styles.statLabel}>Total Appointments</div>
        </div>
        <div style={{...styles.statCard, borderBottom: '3px solid #28a745'}}>
          <div style={styles.statNumber}>{stats.scheduled}</div>
          <div style={styles.statLabel}>Scheduled</div>
        </div>
        <div style={{...styles.statCard, borderBottom: '3px solid #17a2b8'}}>
          <div style={styles.statNumber}>{stats.completed}</div>
          <div style={styles.statLabel}>Completed</div>
        </div>
        <div style={{...styles.statCard, borderBottom: '3px solid #dc3545'}}>
          <div style={styles.statNumber}>{stats.cancelled}</div>
          <div style={styles.statLabel}>Cancelled</div>
        </div>
      </div>

      {/* Book Appointment Form */}
      {showBookForm && (
        <div style={styles.formContainer}>
          <h3>📅 Book New Appointment</h3>
          <form onSubmit={handleBookAppointment} style={styles.form}>
            <div style={styles.formGroup}>
              <label>Select Doctor</label>
              <select
                value={formData.doctorId}
                onChange={(e) => setFormData({...formData, doctorId: e.target.value})}
                required
                style={styles.input}
              >
                <option value="">Select a doctor...</option>
                {doctors.map(d => (
                  <option key={d._id} value={d._id}>
                    {d.name} - {d.specialty || 'General'}
                  </option>
                ))}
              </select>
            </div>
            <div style={styles.formGroup}>
              <label>Date & Time</label>
              <input
                type="datetime-local"
                value={formData.dateTime}
                onChange={(e) => setFormData({...formData, dateTime: e.target.value})}
                required
                style={styles.input}
              />
            </div>
            <div style={styles.formGroup}>
              <label>Reason for Visit</label>
              <textarea
                value={formData.reason}
                onChange={(e) => setFormData({...formData, reason: e.target.value})}
                required
                style={{...styles.input, minHeight: '80px'}}
                placeholder="Describe your symptoms or reason for visit..."
              />
            </div>
            <div style={styles.formActions}>
              <button type="submit" style={styles.submitBtn}>Book Appointment</button>
              <button 
                type="button" 
                onClick={() => setShowBookForm(false)}
                style={styles.cancelBtn}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Appointments List */}
      <h3 style={styles.sectionTitle}>Your Appointments</h3>
      {appointments.length === 0 ? (
        <p style={styles.emptyState}>No appointments found. Book your first appointment!</p>
      ) : (
        <div style={styles.appointmentGrid}>
          {appointments.map((apt) => (
            <div key={apt._id} style={styles.appointmentCard}>
              <div style={styles.cardHeader}>
                <span style={styles.doctorName}>👨‍⚕️ {apt.doctorId?.name || 'Unknown Doctor'}</span>
                <span style={{
                  ...styles.statusBadge,
                  backgroundColor: apt.status === 'completed' ? '#d4edda' : 
                                  apt.status === 'cancelled' ? '#f8d7da' : 
                                  apt.status === 'arrived' ? '#cce5ff' :
                                  apt.status === 'in-progress' ? '#fff3cd' : '#d4edda',
                  color: apt.status === 'completed' ? '#155724' : 
                         apt.status === 'cancelled' ? '#721c24' : 
                         apt.status === 'arrived' ? '#004085' :
                         apt.status === 'in-progress' ? '#856404' : '#155724'
                }}>
                  {apt.status}
                </span>
              </div>
              <div style={styles.cardDetail}>
                <strong>📅 Date:</strong> {new Date(apt.dateTime).toLocaleDateString()}
              </div>
              <div style={styles.cardDetail}>
                <strong>⏰ Time:</strong> {new Date(apt.dateTime).toLocaleTimeString()}
              </div>
              <div style={styles.cardDetail}>
                <strong>💊 Specialty:</strong> {apt.doctorId?.specialty || 'N/A'}
              </div>
              <div style={styles.cardDetail}>
                <strong>📝 Reason:</strong> {apt.reason}
              </div>

              {/* Payment Status */}
              <div style={styles.cardDetail}>
                <strong>💰 Payment:</strong>{' '}
                <span style={{
                  color: apt.paymentStatus === 'paid' ? '#28a745' : '#dc3545',
                  fontWeight: '600'
                }}>
                  {apt.paymentStatus === 'paid'
                    ? (apt.isSimulated ? '✅ Paid (Simulated)' : '✅ Paid')
                    : apt.paymentVerificationStatus === 'pay_at_clinic'
                      ? '⏳ Pay at Clinic'
                      : '⏳ Pending'}
                </span>
                {apt.paymentMethod && (apt.paymentStatus === 'paid' || apt.paymentVerificationStatus === 'pay_at_clinic') && (
                  <span style={styles.paymentMethodBadge}>
                    ({apt.paymentMethod.toUpperCase()})
                  </span>
                )}
              </div>

              {/* Video Call Button */}
              {(apt.status === 'scheduled' || apt.status === 'arrived' || apt.status === 'in-progress') && (
                <div style={styles.videoCallContainer}>
                  <VideoCall 
                    appointmentId={apt._id}
                    patientName={apt.patientId?.name || user?.name || 'Patient'}
                    doctorName={apt.doctorId?.name || 'Doctor'}
                  />
                </div>
              )}

              {/* Payment Button - Show only for scheduled appointments that are not paid */}
              {apt.status === 'scheduled' && apt.paymentStatus !== 'paid' && (
                <button 
                  onClick={() => handlePayment(apt)}
                  style={styles.payBtn}
                >
                  💳 Pay Now ${apt.amount || 50}
                </button>
              )}
              
              {apt.paymentStatus === 'paid' && (
                <span style={styles.paidLabel}>✅ Paid</span>
              )}

              {/* Cancel Button - Only for scheduled appointments */}
              {apt.status === 'scheduled' && (
                <button 
                  onClick={() => handleCancelAppointment(apt._id)}
                  style={styles.cancelAppointmentBtn}
                >
                  ❌ Cancel Appointment
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Active Prescriptions Section */}
      <h3 style={{ ...styles.sectionTitle, marginTop: '30px' }}>💊 Your Prescriptions</h3>
      {prescriptions.length === 0 ? (
        <p style={styles.emptyState}>No active prescriptions found.</p>
      ) : (
        <div style={styles.appointmentGrid}>
          {prescriptions.map((pres) => (
            <div key={pres._id} style={{ ...styles.appointmentCard, borderLeft: '4px solid #6f42c1' }}>
              <div style={styles.cardHeader}>
                <span style={styles.doctorName}>💊 {pres.medications[0]?.name || 'Prescription'}</span>
                <span style={{ ...styles.statusBadge, backgroundColor: '#ede9fe', color: '#5b21b6' }}>
                  {pres.prescriptionNumber}
                </span>
              </div>
              <div style={styles.cardDetail}>
                <strong>👨‍⚕️ Doctor:</strong> {pres.doctorId?.name || 'N/A'}
              </div>
              <div style={styles.cardDetail}>
                <strong>Dosage:</strong> {pres.medications[0]?.dosage} ({pres.medications[0]?.frequency})
              </div>
              <div style={styles.cardDetail}>
                <strong>Refills Left:</strong> {pres.refillsRemaining}
              </div>
              <button
                onClick={() => downloadPrescriptionPDF(pres._id, pres.prescriptionNumber)}
                style={{ ...styles.payBtn, background: '#dc3545' }}
              >
                📄 Download Prescription PDF
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Payment Modal */}
      {showPaymentModal && selectedAppointment && (
        <PaymentModal
          appointmentId={selectedAppointment._id}
          amount={selectedAppointment.amount || 50}
          doctorName={selectedAppointment.doctorId?.name || 'Doctor'}
          dateTime={selectedAppointment.dateTime}
          onClose={() => setShowPaymentModal(false)}
          onSuccess={handlePaymentSuccess}
        />
      )}

      {/* Patient Medical History Modal (Read-only for patient) */}
      {showMedicalHistory && user?._id && (
        <PatientMedicalHistory
          patientId={user._id}
          onClose={() => setShowMedicalHistory(false)}
        />
      )}
    </div>
  );
};

const styles = {
  container: {
    padding: '20px',
    maxWidth: '1200px',
    margin: '0 auto'
  },
  loading: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: '200px',
    fontSize: '18px',
    color: '#666'
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '30px',
    flexWrap: 'wrap'
  },
  title: {
    fontSize: '28px',
    margin: 0,
    color: '#333'
  },
  subtitle: {
    color: '#666',
    margin: '5px 0 0 0'
  },
  bookBtn: {
    background: '#1a73e8',
    color: 'white',
    border: 'none',
    padding: '12px 24px',
    borderRadius: '4px',
    fontSize: '16px',
    cursor: 'pointer',
    fontWeight: '600'
  },
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '20px',
    marginBottom: '30px'
  },
  statCard: {
    background: 'white',
    padding: '20px',
    borderRadius: '8px',
    boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
    textAlign: 'center',
    borderBottom: '3px solid #1a73e8'
  },
  statNumber: {
    fontSize: '32px',
    fontWeight: 'bold',
    color: '#1a73e8'
  },
  statLabel: {
    color: '#666',
    marginTop: '5px'
  },
  formContainer: {
    background: 'white',
    padding: '20px',
    borderRadius: '8px',
    boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
    marginBottom: '30px'
  },
  form: {
    display: 'grid',
    gap: '15px'
  },
  formGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '5px'
  },
  input: {
    padding: '10px',
    border: '1px solid #ddd',
    borderRadius: '4px',
    fontSize: '14px',
    fontFamily: 'inherit'
  },
  formActions: {
    display: 'flex',
    gap: '10px',
    marginTop: '10px'
  },
  submitBtn: {
    background: '#28a745',
    color: 'white',
    border: 'none',
    padding: '10px 20px',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: '600'
  },
  cancelBtn: {
    background: '#dc3545',
    color: 'white',
    border: 'none',
    padding: '10px 20px',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: '600'
  },
  sectionTitle: {
    marginBottom: '20px',
    color: '#333'
  },
  emptyState: {
    color: '#666',
    textAlign: 'center',
    padding: '40px',
    background: '#f8f9fa',
    borderRadius: '8px'
  },
  appointmentGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))',
    gap: '20px'
  },
  appointmentCard: {
    background: 'white',
    padding: '15px',
    borderRadius: '8px',
    boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
    borderLeft: '4px solid #1a73e8'
  },
  cardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '10px'
  },
  doctorName: {
    fontWeight: 'bold',
    fontSize: '16px'
  },
  statusBadge: {
    padding: '4px 8px',
    borderRadius: '4px',
    fontSize: '12px',
    textTransform: 'capitalize'
  },
  cardDetail: {
    marginBottom: '5px',
    fontSize: '14px',
    color: '#555'
  },
  paymentMethodBadge: {
    fontSize: '11px',
    color: '#666',
    marginLeft: '5px',
    background: '#f0f0f0',
    padding: '2px 6px',
    borderRadius: '3px'
  },
  videoCallContainer: {
    marginTop: '10px',
    marginBottom: '10px'
  },
  payBtn: {
    background: '#28a745',
    color: 'white',
    border: 'none',
    padding: '8px 12px',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '12px',
    marginTop: '10px',
    width: '100%',
    fontWeight: '600'
  },
  paidLabel: {
    background: '#d4edda',
    color: '#155724',
    padding: '6px 12px',
    borderRadius: '4px',
    fontSize: '12px',
    textAlign: 'center',
    display: 'block',
    marginTop: '10px',
    fontWeight: '600'
  },
  cancelAppointmentBtn: {
    marginTop: '10px',
    background: '#dc3545',
    color: 'white',
    border: 'none',
    padding: '8px 12px',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '12px',
    width: '100%'
  }
};

export default PatientDashboard;