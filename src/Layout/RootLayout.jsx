import { useEffect } from "react";
import { Outlet } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import { useAuth } from "../context/AuthContext";
import { runSync } from "../lib/sync";

const RootLayout = () => {
  const { user, refreshSession } = useAuth();

  useEffect(() => {
    const handleOnline = () => {
      refreshSession?.();
      if (user?.id) runSync(user.id).catch((e) => console.warn("Sync on reconnect failed:", e));
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [user?.id, refreshSession]);

  return (
    <div className="flex flex-col sm:flex-row min-h-screen bg-[#F7F7F7]">
      <Sidebar />
      <div className="flex-1 w-full p-4 sm:p-6 lg:p-8 transition-all duration-300">
        <Outlet />
      </div>
    </div>
  );
};

export default RootLayout;
